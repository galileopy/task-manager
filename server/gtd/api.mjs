import { randomUUID } from 'node:crypto';
import express from 'express';
import { STATUS, TAG, TW_STATUS } from '@task-manager/shared/vocab';
import {
  bucketMoveSpec,
  ERR_TASK_NOT_FOUND,
  ERR_WAITING_NEEDS_BLOCKER,
  ERR_TASK_STARTED,
  ERR_TICK_NEEDS_DEFER,
  ERR_ANNOTATION_UNRESOLVED,
} from '@task-manager/mcp/service';
import {
  toTaskRecord,
  withAgeDays,
  isDeferredFuture,
  isoToTw,
  priorityToTw,
} from './serialize.mjs';

// The /api/v1 contract reimplemented on TaskService + the JSON sidecar. Every
// response field name is dictated by the coder_c frontend (gtd-app/public);
// see serialize.mjs for the field-by-field justification.

const GTD_STATE_TAGS = [TAG.IN, TAG.NEXT, TAG.WAITING, TAG.SOMEDAY];

// GTD task statuses (the frontend's vocabulary; STATUS_TO_TAG maps the
// bucket statuses onto the Taskwarrior tags above).
const STATUS_TO_TAG = {
  [STATUS.INBOX]: TAG.IN,
  [STATUS.NEXT]: TAG.NEXT,
  [STATUS.WAITING]: TAG.WAITING,
  [STATUS.SOMEDAY]: TAG.SOMEDAY,
};

// Taskwarrior export flags / filters.
const TW_CONTEXT_NONE = 'rc.context=none';
const TW_PENDING = `status:${TW_STATUS.PENDING}`;

// A tickler date is a bare calendar day (YYYY-MM-DD) from the UI date picker.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// Event-log types appended to the sidecar.
const EVENT_CREATED = 'created';
const EVENT_COMPLETED = 'completed';
const EVENT_DROPPED = 'dropped';
const EVENT_CLARIFIED = 'clarified';
const EVENT_STATUS_CHANGED = 'status_changed';
const EVENT_DEFERRED = 'deferred';
const EVENT_TASK_EDITED = 'task_edited';
// start/stop toggle Taskwarrior's active timer; they don't change the GTD
// bucket, so they carry their own types rather than status_changed.
const EVENT_STARTED = 'started';
const EVENT_STOPPED = 'stopped';

// Default project metadata.
const DEFAULT_REVIEW_CADENCE_DAYS = 7;
const PROJECT_STATUS_ACTIVE = 'active';
const MS_PER_DAY = 86400000;

// HTTP status codes.
const HTTP_CREATED = 201;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_SERVER_ERROR = 500;

// Service-level rejections that describe a caller mistake, not a fault here.
const SERVICE_ERROR_STATUS = {
  [ERR_TASK_NOT_FOUND]: HTTP_NOT_FOUND,
  [ERR_WAITING_NEEDS_BLOCKER]: HTTP_BAD_REQUEST,
  [ERR_TASK_STARTED]: HTTP_BAD_REQUEST,
  [ERR_TICK_NEEDS_DEFER]: HTTP_BAD_REQUEST,
  [ERR_ANNOTATION_UNRESOLVED]: HTTP_BAD_REQUEST,
};

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// ---------------------------------------------------------------------------
// Capacity filters shared by /tasks and /tasks/ready: cap by time estimate
// (tasks without an estimate are excluded when the cap is set) and by energy
// (tasks without an energy always pass).
function applyCapacityFilters(items, q) {
  if (q.max_minutes) items = items.filter((t) => t.timeEstimateMinutes != null && t.timeEstimateMinutes <= Number(q.max_minutes));
  if (q.max_energy) {
    const rank = { low: 1, medium: 2, high: 3 };
    const cap = rank[q.max_energy];
    if (cap) items = items.filter((t) => !t.energy || rank[t.energy] <= cap);
  }
  return items;
}

// ---------------------------------------------------------------------------
// PATCH /tasks/:id body (UpdateTaskDto) -> a TaskService.modify spec.
// Throws an httpError(400) on an invalid combination. Depends only on the body:
// the service resolves the final tag set itself, so no read-back of the current
// record is needed here (the caller still reads it, for the event log).
// ---------------------------------------------------------------------------
function buildModifySpec(body) {
  const spec = {};
  const addTags = [];
  const removeTags = [];

  if (body.status !== undefined && STATUS_TO_TAG[body.status]) {
    // Re-bucket through the shared rule, so this route, clarify() and the legacy
    // dashboard routes cannot drift. It also clears `tick`/`wait`, which is what
    // makes a bucket move on a deferred task actually surface the task.
    //
    // Two clears are deliberately NOT spelled out here: `waitingon` (dropped by
    // TaskService's #withBlockerInvariant off the resolved tag set) and the
    // mirrored tickle `due` (#withTicklerDueInvariant). Both are service-level so
    // every caller inherits them — don't re-add them locally.
    const move = bucketMoveSpec(STATUS_TO_TAG[body.status]);
    addTags.push(...move.addTags);
    removeTags.push(...move.removeTags);
    spec.wait = move.wait;
  }

  if (body.status === STATUS.WAITING) {
    const who = (body.waitingOn ?? '').trim();
    if (!who) throw httpError(HTTP_BAD_REQUEST, 'waitingOn is required when status is waiting');
  }

  const set = (key, value) => {
    if (value === undefined) return;
    spec[key] = value;
  };

  set('description', body.title);
  set('project', body.projectId);
  set('context', body.context);
  set('energy', body.energy);
  set('brainpower', body.brainpower);
  set('estimate', body.timeEstimateMinutes);
  set('waitingon', body.waitingOn);
  set('gtdnote', body.notes);
  set('gtdparent', body.parentTaskId);
  if (body.dueAt !== undefined) spec.due = body.dueAt ? isoToTw(body.dueAt) : null;
  if (body.priority !== undefined) spec.priority = priorityToTw(body.priority);

  // Defer: a wait date parks the task in the tickler (tagged `tick`); clearing
  // it pulls the task back out.
  if (body.deferUntil !== undefined) {
    if (body.deferUntil) {
      spec.wait = isoToTw(body.deferUntil);
      addTags.push(TAG.TICK);
    } else {
      spec.wait = null;
      removeTags.push(TAG.TICK);
    }
  }

  // `tags` replaces the user-facing tag set. The service owns that resolution
  // (base = tags, then removeTags, then addTags), so hand it straight through
  // rather than reconciling against `current` a second time here — a status
  // re-bucket above still composes, since its tag edits apply on top.
  if (Array.isArray(body.tags)) spec.tags = body.tags;

  // A tag must never be in both lists — the target state tag is also a member
  // of GTD_STATE_TAGS, so without this the removal would cancel the add.
  const finalRemove = removeTags.filter((t) => !addTags.includes(t));
  if (addTags.length) spec.addTags = addTags;
  if (finalRemove.length) spec.removeTags = finalRemove;
  return spec;
}

export function registerGtdApi(app, { tasks, sidecar }) {
  const json = express.json();
  const r = express.Router();

  // --- shared helpers ------------------------------------------------------
  // rc.context=none makes the API deterministic regardless of the CLI's active
  // Taskwarrior context.
  const exportRecords = async (filter = []) =>
    (await tasks.export([TW_CONTEXT_NONE, ...filter])).map(toTaskRecord);

  const pendingRecords = async () => exportRecords([TW_PENDING]);

  const getOne = async (id) => {
    const [tw] = await tasks.export([TW_CONTEXT_NONE, id]);
    return tw ? toTaskRecord(tw) : null;
  };

  const validateContext = (store, value) => {
    if (value == null || value === '') return;
    const active = store.contexts.filter((c) => !c.archivedAt).map((c) => c.label);
    if (active.length && !active.includes(value)) {
      throw httpError(HTTP_BAD_REQUEST, `unknown context: ${value}`);
    }
  };

  const appendEvent = (taskId, projectId, type, payload = {}) =>
    sidecar.mutate((store) => {
      store.events.push({ id: randomUUID(), taskId, projectId, type, payload, at: new Date().toISOString() });
    });

  const asyncRoute = (fn) => (req, res) => {
    Promise.resolve(fn(req, res)).catch((err) => {
      // A service-level "no such task" is the caller's mistake, so it answers
      // 404 like the routes that read the task before writing.
      const status = err.status || SERVICE_ERROR_STATUS[err.code] || HTTP_SERVER_ERROR;
      if (status >= HTTP_SERVER_ERROR) console.error('gtd api error:', err);
      res.status(status).json({
        title: status >= HTTP_SERVER_ERROR ? 'Internal error' : 'Bad request',
        detail: String(err.message || err),
      });
    });
  };

  // =========================================================================
  // TASKS — literal sub-routes BEFORE :id
  // =========================================================================
  r.get('/tasks/inbox', asyncRoute(async (_req, res) => {
    // Delegates to the shared classifier (TaskService.inbox) — the same reading
    // as the list_inbox tool and the dashboard inbox bucket.
    const items = (await tasks.inbox()).map(toTaskRecord);
    res.json({ count: items.length, items });
  }));

  const readyTasks = (records, now, context) =>
    records.filter(
      (t) =>
        t.status === STATUS.NEXT &&
        !isDeferredFuture(t, now) &&
        (!context || t.context === context),
    );

  r.get('/tasks/ready', asyncRoute(async (req, res) => {
    const now = Date.now();
    const context = req.query.context || undefined;
    res.json(applyCapacityFilters(readyTasks(await pendingRecords(), now, context), req.query));
  }));

  r.get('/tasks/today', asyncRoute(async (_req, res) => {
    const now = Date.now();
    const store = await sidecar.read();
    const records = await pendingRecords();
    const inboxCount = records.filter((t) => t.status === STATUS.INBOX && !isDeferredFuture(t, now)).length;
    const ready = readyTasks(records, now, store.settings.defaultContext || undefined);
    const overdue = records
      .filter(
        (t) =>
          t.status !== STATUS.INBOX &&
          !isDeferredFuture(t, now) &&
          t.dueAt &&
          new Date(t.dueAt).getTime() < now,
      )
      .map((t) => withAgeDays(t, now));
    res.json({ inboxCount, ready, overdue });
  }));

  r.get('/tasks/waiting', asyncRoute(async (_req, res) => {
    const now = Date.now();
    const items = (await pendingRecords())
      .filter((t) => t.status === STATUS.WAITING && !isDeferredFuture(t, now))
      .map((t) => withAgeDays(t, now));
    res.json(items);
  }));

  r.get('/tasks/someday', asyncRoute(async (_req, res) => {
    const now = Date.now();
    const items = (await pendingRecords())
      .filter((t) => t.status === STATUS.SOMEDAY && !isDeferredFuture(t, now))
      .map((t) => withAgeDays(t, now));
    res.json(items);
  }));

  r.get('/tasks/tickler', asyncRoute(async (_req, res) => {
    // The asleep set — wait-deferred (status:waiting) plus a +tick task dated by
    // `due` alone (still status:pending). TaskService.tickler owns that union;
    // the dashboard tab and the list_tickler tool read the same one.
    res.json((await tasks.tickler()).map(toTaskRecord));
  }));

  // Create a NEW task straight into the tickler (capture + defer in one call).
  // Parity for the add_tickler MCP tool; the semantics live in
  // TaskService.addTickler, this route just logs the create + defer events.
  r.post('/tasks/tickler', json, asyncRoute(async (req, res) => {
    const description = (req.body?.description || '').trim();
    const date = (req.body?.date || '').trim();
    if (!description) throw httpError(HTTP_BAD_REQUEST, 'description is required');
    if (!ISO_DATE.test(date)) throw httpError(HTTP_BAD_REQUEST, 'a date (YYYY-MM-DD) is required');
    const record = toTaskRecord(await tasks.addTickler(description, { date }));
    await appendEvent(record.id, null, EVENT_CREATED, { title: description });
    await appendEvent(record.id, null, EVENT_DEFERRED, { deferUntil: date });
    res.status(HTTP_CREATED).json(record);
  }));

  // Capture: a decision-free inbox drop (+in, no project). Parity for the
  // capture_task tool; the semantics live in TaskService.capture, this route
  // just logs the create event.
  r.post('/tasks/capture', json, asyncRoute(async (req, res) => {
    const description = (req.body?.description || '').trim();
    if (!description) throw httpError(HTTP_BAD_REQUEST, 'description is required');
    const tw = await tasks.capture(description);
    const record = toTaskRecord(tw);
    await appendEvent(record.id, null, EVENT_CREATED, { title: description });
    res.status(HTTP_CREATED).json(record);
  }));

  // Clarify: sort an inbox task into a bucket (next/waiting/someday). Parity
  // for the clarify_task tool.
  r.post('/tasks/clarify', json, asyncRoute(async (req, res) => {
    const { uuid, bucket, project, waitingOn } = req.body ?? {};
    if (!uuid) throw httpError(HTTP_BAD_REQUEST, 'uuid is required');
    if (bucket === STATUS.WAITING && !(waitingOn ?? '').trim()) {
      throw httpError(HTTP_BAD_REQUEST, 'waitingOn is required when bucket is waiting');
    }
    const current = await getOne(uuid);
    if (!current) throw httpError(HTTP_NOT_FOUND, 'task not found');
    let tw;
    try {
      tw = await tasks.clarify(uuid, { bucket, project, waitingOn });
    } catch (err) {
      throw httpError(HTTP_BAD_REQUEST, err.message);
    }
    await appendEvent(uuid, null, EVENT_CLARIFIED, { bucket });
    res.json(toTaskRecord(tw));
  }));

  r.get('/tasks', asyncRoute(async (req, res) => {
    const now = Date.now();
    const q = req.query;
    let items = (await pendingRecords()).filter((t) => !isDeferredFuture(t, now));
    if (q.status) items = items.filter((t) => t.status === q.status);
    if (q.context) items = items.filter((t) => t.context === q.context);
    if (q.project_id) items = items.filter((t) => t.projectId === q.project_id);
    else if (q.include_unscoped === 'true') items = items.filter((t) => !t.projectId);
    if (q.due_before) items = items.filter((t) => t.dueAt && t.dueAt < q.due_before);
    items = applyCapacityFilters(items, q);
    const tagFilter = [].concat(q.tag || []);
    if (tagFilter.length) items = items.filter((t) => tagFilter.every((tag) => t.tags.includes(tag)));
    if (q.search) {
      const needle = String(q.search).toLowerCase();
      items = items.filter((t) =>
        (t.title || '').toLowerCase().includes(needle) ||
        (t.notes || '').toLowerCase().includes(needle));
    }
    res.json(items);
  }));

  r.post('/tasks', json, asyncRoute(async (req, res) => {
    const title = (req.body?.title || '').trim();
    if (!title) throw httpError(HTTP_BAD_REQUEST, 'title is required');
    const tw = await tasks.add(title, { tags: ['in'] });
    const record = toTaskRecord(tw);
    await appendEvent(record.id, null, EVENT_CREATED, { title });
    res.status(HTTP_CREATED).json(record);
  }));

  // Record the event that best describes a PATCH: a completion, a re-bucket
  // (clarified out of the inbox vs a plain status change), a defer, or a
  // catch-all edit.
  const recordPatchEvent = async (id, body, current) => {
    if (body.status === STATUS.DONE) {
      await appendEvent(id, null, EVENT_COMPLETED, {});
    } else if (body.status && body.status !== current.status) {
      const type = current.status === STATUS.INBOX ? EVENT_CLARIFIED : EVENT_STATUS_CHANGED;
      await appendEvent(id, null, type, { from: current.status, to: body.status });
    } else if (body.deferUntil) {
      await appendEvent(id, null, EVENT_DEFERRED, { deferUntil: body.deferUntil });
    } else {
      await appendEvent(id, null, EVENT_TASK_EDITED, {});
    }
  };

  r.patch('/tasks/:id', json, asyncRoute(async (req, res) => {
    const id = req.params.id;
    const current = await getOne(id);
    if (!current) throw httpError(HTTP_NOT_FOUND, 'task not found');
    const body = req.body || {};

    if (body.context !== undefined) {
      validateContext(await sidecar.read(), body.context);
    }

    // Terminal transitions bypass the modify spec.
    if (body.status === STATUS.DROPPED) {
      const tw = await tasks.delete(id);
      await appendEvent(id, null, EVENT_DROPPED, {});
      return res.json(toTaskRecord(tw));
    }

    let tw = await tasks.modify(id, buildModifySpec(body));
    if (body.status === STATUS.DONE) tw = await tasks.done(id);
    await recordPatchEvent(id, body, current);
    res.json(toTaskRecord(tw));
  }));

  r.post('/tasks/:id/complete', json, asyncRoute(async (req, res) => {
    const tw = await tasks.done(req.params.id);
    if (!tw) throw httpError(HTTP_NOT_FOUND, 'task not found');
    await appendEvent(req.params.id, null, EVENT_COMPLETED, {});
    res.json(toTaskRecord(tw));
  }));

  r.post('/tasks/:id/drop', json, asyncRoute(async (req, res) => {
    const tw = await tasks.delete(req.params.id);
    if (!tw) throw httpError(HTTP_NOT_FOUND, 'task not found');
    await appendEvent(req.params.id, null, EVENT_DROPPED, {});
    res.json(toTaskRecord(tw));
  }));

  // Move a task to the Tickler: tag `tick`, set wait+due to the picked date, and
  // clear the GTD-state tags. A future `wait` parks the task out of the pending
  // set until the date, so it drops off every list until then. Distinct from
  // Someday (dateless). A date (YYYY-MM-DD) is required.
  //
  // Parity for the set_tickler tool. This is the ONLY route for the operation —
  // a second copy lived at POST /gtd/tickle (same service call, same event, uuid
  // in the body) that only the service tests ever reached; it is gone.
  r.post('/tasks/:id/tickler', json, asyncRoute(async (req, res) => {
    const date = (req.body?.date || '').trim();
    if (!ISO_DATE.test(date)) throw httpError(HTTP_BAD_REQUEST, 'a date (YYYY-MM-DD) is required');
    const current = await getOne(req.params.id);
    if (!current) throw httpError(HTTP_NOT_FOUND, 'task not found');
    const tw = await tasks.tickle(req.params.id, { date });
    await appendEvent(req.params.id, null, EVENT_DEFERRED, { deferUntil: date });
    res.json(toTaskRecord(tw));
  }));

  // Toggle Taskwarrior's active timer. Parity for start_task / stop_task. These
  // don't re-bucket, so they log their own started/stopped types (not
  // status_changed). A missing task 404s like the other :id write routes.
  r.post('/tasks/:id/start', json, asyncRoute(async (req, res) => {
    const tw = await tasks.start(req.params.id);
    if (!tw) throw httpError(HTTP_NOT_FOUND, 'task not found');
    await appendEvent(req.params.id, null, EVENT_STARTED, {});
    res.json(toTaskRecord(tw));
  }));

  r.post('/tasks/:id/stop', json, asyncRoute(async (req, res) => {
    const tw = await tasks.stop(req.params.id);
    if (!tw) throw httpError(HTTP_NOT_FOUND, 'task not found');
    await appendEvent(req.params.id, null, EVENT_STOPPED, {});
    res.json(toTaskRecord(tw));
  }));

  // Add an annotation. Parity for annotate_task; logs task_edited.
  r.post('/tasks/:id/annotate', json, asyncRoute(async (req, res) => {
    const note = (req.body?.note ?? '').trim();
    if (!note) throw httpError(HTTP_BAD_REQUEST, 'note is required');
    const tw = await tasks.annotate(req.params.id, note);
    if (!tw) throw httpError(HTTP_NOT_FOUND, 'task not found');
    await appendEvent(req.params.id, null, EVENT_TASK_EDITED, { note });
    res.json(toTaskRecord(tw));
  }));

  // Remove an annotation, or replace its text when replaceWith is present.
  // Parity for denotate_task. Naming an annotation that doesn't resolve is the
  // caller's mistake (ERR_ANNOTATION_UNRESOLVED -> 400), not a server fault.
  r.post('/tasks/:id/denotate', json, asyncRoute(async (req, res) => {
    const note = (req.body?.note ?? '').trim();
    if (!note) throw httpError(HTTP_BAD_REQUEST, 'note is required');
    const replaceWith = (req.body?.replaceWith ?? '').trim();
    const tw = replaceWith
      ? await tasks.replaceAnnotation(req.params.id, note, replaceWith)
      : await tasks.denotate(req.params.id, note);
    if (!tw) throw httpError(HTTP_NOT_FOUND, 'task not found');
    await appendEvent(req.params.id, null, EVENT_TASK_EDITED, { note, replaceWith: replaceWith || null });
    res.json(toTaskRecord(tw));
  }));

  // =========================================================================
  // PROJECTS — id == slug == the TW `project:` string
  // =========================================================================
  const buildProject = (slug, store, records, now) => {
    const meta = store.projects[slug] || {};
    const projectTasks = records.filter((t) => t.projectId === slug && !isDeferredFuture(t, now));
    const next = projectTasks.find((t) => t.status === STATUS.NEXT) || null;
    const status = meta.status || PROJECT_STATUS_ACTIVE;
    return {
      id: slug,
      name: meta.name || slug,
      outcome: meta.outcome ?? null,
      status,
      reviewCadenceDays: meta.reviewCadenceDays ?? DEFAULT_REVIEW_CADENCE_DAYS,
      lastReviewedAt: meta.lastReviewedAt ?? null,
      stuck: status === PROJECT_STATUS_ACTIVE && !next,
      nextAction: next ? { id: next.id, title: next.title } : null,
      tasks: projectTasks,
    };
  };

  const allProjectSlugs = (store, records) => {
    const slugs = new Set(Object.keys(store.projects));
    for (const t of records) if (t.projectId) slugs.add(t.projectId);
    return [...slugs].sort((a, b) => a.localeCompare(b));
  };

  r.get('/projects', asyncRoute(async (_req, res) => {
    const now = Date.now();
    const store = await sidecar.read();
    const records = await pendingRecords();
    const projects = allProjectSlugs(store, records).map((slug) => {
      const { tasks: _omit, ...rest } = buildProject(slug, store, records, now);
      return rest;
    });
    res.json(projects);
  }));

  r.get('/projects/:id', asyncRoute(async (req, res) => {
    const now = Date.now();
    const store = await sidecar.read();
    const records = await pendingRecords();
    res.json(buildProject(req.params.id, store, records, now));
  }));

  r.post('/projects', json, asyncRoute(async (req, res) => {
    const name = (req.body?.name || '').trim();
    if (!name) throw httpError(HTTP_BAD_REQUEST, 'name is required');
    const outcome = req.body?.outcome ?? null;
    const created = await sidecar.mutate((store) => {
      if (!store.projects[name]) {
        store.projects[name] = { name, outcome, status: PROJECT_STATUS_ACTIVE, reviewCadenceDays: DEFAULT_REVIEW_CADENCE_DAYS, lastReviewedAt: null };
        store.events.push({ id: randomUUID(), taskId: null, projectId: name, type: 'project_created', payload: { name }, at: new Date().toISOString() });
      }
      return store.projects[name];
    });
    res.status(HTTP_CREATED).json({ id: name, name: created.name, outcome: created.outcome, status: created.status, reviewCadenceDays: created.reviewCadenceDays });
  }));

  r.patch('/projects/:id', json, asyncRoute(async (req, res) => {
    const slug = req.params.id;
    const body = req.body || {};
    // A rename cascades onto every task carrying the old project name.
    let renamedTo = null;
    if (body.name && body.name !== slug) {
      const affected = await tasks.export([TW_CONTEXT_NONE, TW_PENDING, `project:${slug}`]);
      for (const tw of affected) await tasks.modify(tw.uuid, { project: body.name });
      renamedTo = body.name;
    }
    const updated = await sidecar.mutate((store) => {
      const meta = store.projects[slug] || { name: slug, outcome: null, status: PROJECT_STATUS_ACTIVE, reviewCadenceDays: DEFAULT_REVIEW_CADENCE_DAYS, lastReviewedAt: null };
      if (body.outcome !== undefined) meta.outcome = body.outcome;
      if (body.status !== undefined) meta.status = body.status;
      if (body.reviewCadenceDays !== undefined) meta.reviewCadenceDays = body.reviewCadenceDays;
      if (body.markReviewedNow) meta.lastReviewedAt = new Date().toISOString();
      if (renamedTo) {
        meta.name = renamedTo;
        delete store.projects[slug];
        store.projects[renamedTo] = meta;
      } else {
        store.projects[slug] = meta;
      }
      const finalSlug = renamedTo || slug;
      const type = body.markReviewedNow ? 'project_reviewed' : 'project_edited';
      store.events.push({ id: randomUUID(), taskId: null, projectId: finalSlug, type, payload: {}, at: new Date().toISOString() });
      return { id: finalSlug, ...meta };
    });
    res.json(updated);
  }));

  // =========================================================================
  // CONTEXTS — sidecar only
  // =========================================================================
  const contextView = (c) => ({ id: c.id, label: c.label, sortOrder: c.sortOrder, archivedAt: c.archivedAt ?? null });

  r.get('/contexts', asyncRoute(async (req, res) => {
    const includeArchived = req.query.include_archived === 'true';
    const store = await sidecar.read();
    const list = store.contexts
      .filter((c) => includeArchived || !c.archivedAt)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(contextView);
    res.json(list);
  }));

  r.post('/contexts', json, asyncRoute(async (req, res) => {
    const label = (req.body?.label || '').trim();
    if (!label) throw httpError(HTTP_BAD_REQUEST, 'label is required');
    const created = await sidecar.mutate((store) => {
      if (store.contexts.some((c) => !c.archivedAt && c.label === label)) {
        throw httpError(HTTP_CONFLICT, `context already exists: ${label}`);
      }
      const sortOrder = store.contexts.reduce((max, c) => Math.max(max, c.sortOrder), 0) + 1;
      const ctx = { id: randomUUID(), label, sortOrder, archivedAt: null };
      store.contexts.push(ctx);
      return ctx;
    });
    res.status(HTTP_CREATED).json(contextView(created));
  }));

  r.patch('/contexts/:id', json, asyncRoute(async (req, res) => {
    const body = req.body || {};
    const updated = await sidecar.mutate((store) => {
      const ctx = store.contexts.find((c) => c.id === req.params.id);
      if (!ctx) throw httpError(HTTP_NOT_FOUND, 'context not found');
      if (body.label !== undefined) ctx.label = body.label;
      if (body.sortOrder !== undefined) ctx.sortOrder = body.sortOrder;
      if (body.archived !== undefined) ctx.archivedAt = body.archived ? new Date().toISOString() : null;
      return ctx;
    });
    res.json(contextView(updated));
  }));

  // =========================================================================
  // SETTINGS
  // =========================================================================
  r.get('/settings', asyncRoute(async (_req, res) => {
    const store = await sidecar.read();
    res.json(store.settings);
  }));

  r.patch('/settings', json, asyncRoute(async (req, res) => {
    const body = req.body || {};
    const allowed = ['defaultContext', 'inboxAgeThresholdDays', 'waitingAgeThresholdDays', 'somedayAgeThresholdDays'];
    const updated = await sidecar.mutate((store) => {
      for (const key of allowed) if (body[key] !== undefined) store.settings[key] = body[key];
      return store.settings;
    });
    res.json(updated);
  }));

  // =========================================================================
  // REVIEWS — weekly. Frontend reads report.{inboxCount, agingInbox,
  // agingWaiting, agingSomeday, stuckProjects, overdueProjects}.
  // =========================================================================
  r.get('/reviews/weekly', asyncRoute(async (_req, res) => {
    const now = Date.now();
    const store = await sidecar.read();
    const records = await pendingRecords();
    const visible = records.filter((t) => !isDeferredFuture(t, now));
    const s = store.settings;

    const agingOf = (status, thresholdDays) =>
      visible
        .filter((t) => t.status === status)
        .map((t) => withAgeDays(t, now))
        .filter((t) => t.ageDays >= thresholdDays);

    const inbox = visible.filter((t) => t.status === STATUS.INBOX);
    const agingInbox = agingOf(STATUS.INBOX, s.inboxAgeThresholdDays);
    const agingWaiting = agingOf(STATUS.WAITING, s.waitingAgeThresholdDays);
    const agingSomeday = agingOf(STATUS.SOMEDAY, s.somedayAgeThresholdDays);

    const projects = allProjectSlugs(store, records).map((slug) => buildProject(slug, store, records, now));
    const projectView = (p) => ({ id: p.id, name: p.name, status: p.status, outcome: p.outcome });
    const stuckProjects = projects.filter((p) => p.stuck).map(projectView);
    const overdueProjects = projects
      .filter((p) => {
        if (p.status !== PROJECT_STATUS_ACTIVE || !p.reviewCadenceDays) return false;
        if (!p.lastReviewedAt) return true;
        return new Date(p.lastReviewedAt).getTime() + p.reviewCadenceDays * MS_PER_DAY < now;
      })
      .map(projectView);

    const nextActions = visible.filter((t) => t.status === STATUS.NEXT);
    const waiting = visible.filter((t) => t.status === STATUS.WAITING);
    const someday = visible.filter((t) => t.status === STATUS.SOMEDAY);

    res.json({
      steps: ['clear', 'current'],
      report: {
        inboxCount: inbox.length,
        agingInbox,
        agingWaiting,
        agingSomeday,
        stuckProjects,
        overdueProjects,
      },
      current: {
        nextActions,
        waiting,
        someday,
        projects: projects.map(({ tasks: _t, ...rest }) => rest),
      },
    });
  }));

  // =========================================================================
  // EVENTS
  // =========================================================================
  r.get('/events', asyncRoute(async (req, res) => {
    const { task_id, project_id } = req.query;
    const store = await sidecar.read();
    let events = store.events;
    if (task_id) events = events.filter((e) => e.taskId === task_id);
    if (project_id) events = events.filter((e) => e.projectId === project_id);
    events = [...events].sort((a, b) => (a.at < b.at ? 1 : -1));
    res.json(events);
  }));

  app.use('/api/v1', r);
}
