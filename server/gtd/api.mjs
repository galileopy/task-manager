// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import express from 'express';
import { STATUS, TAG, TW_STATUS } from '../../shared/vocab.js';
import {
  bucketMoveSpec,
  ERR_TASK_NOT_FOUND,
  ERR_WAITING_NEEDS_BLOCKER,
  ERR_BLOCKER_NEEDS_WAITING,
  ERR_TASK_STARTED,
  ERR_TICK_NEEDS_DEFER,
  ERR_ANNOTATION_UNRESOLVED,
  ERR_COMMAND_REFUSED,
  ERR_INVALID_BUCKET,
  ERR_INVALID_STAGE,
  ERR_INVALID_MOVE,
  ERR_INVALID_WINDOW,
  ERR_EMPTY_SPEC,
  ERR_BULK_TOO_LARGE,
  ERR_NOT_FLOW_TASK,
  ERR_INVALID_BLOCKER,
  ERR_STAGE_NOT_EDITABLE,
  ERR_INVALID_PROJECT,
  ERR_PROJECT_EXISTS,
  emptyBuckets,
} from '../../mcp/services/TaskService.mjs';
import {
  ERR_CONTEXT_EXISTS,
  ERR_CONTEXT_NOT_FOUND,
  PROJECT_STATUSES,
} from './sidecar.mjs';
import {
  applyCapacityFilters,
  readyTasks,
  overdueTasks,
  inboxCount,
  buildProject,
  allProjectSlugs,
  awakeRecords,
  agingOf,
  isOverdueForReview,
} from './select.mjs';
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

// GTD task statuses (the frontend's vocabulary; STATUS_TO_TAG maps the
// bucket statuses onto the Taskwarrior tags above).
const STATUS_TO_TAG = {
  [STATUS.INBOX]: TAG.IN,
  [STATUS.NEXT]: TAG.NEXT,
  [STATUS.WAITING]: TAG.WAITING,
  [STATUS.SOMEDAY]: TAG.SOMEDAY,
  [STATUS.REFERENCE]: TAG.REFERENCE,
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
// start/stop toggle Taskwarrior's active timer, so they carry their own types
// rather than status_changed. A start that unparks the task logs BOTH: the
// timer event, and the status_changed for the promotion to `next`.
const EVENT_STARTED = 'started';
const EVENT_STOPPED = 'stopped';
const EVENT_REOPENED = 'reopened';
const EVENT_BULK_MODIFIED = 'bulk_modified';
const EVENT_FLOWSTAGE_SET = 'flowstage_set';
const EVENT_FLOW_BLOCKED = 'flow_blocked';
const EVENT_FLOW_UNBLOCKED = 'flow_unblocked';
const EVENT_MOVED = 'moved';
const EVENT_PROJECT_ARCHIVED = 'project_archived';
const EVENT_PROJECT_RESTORED = 'project_restored';

// HTTP status codes.
const HTTP_CREATED = 201;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_SERVER_ERROR = 500;

const QUERY_TRUE = 'true';

// Service-level rejections that describe a caller mistake, not a fault here.
const SERVICE_ERROR_STATUS = {
  [ERR_TASK_NOT_FOUND]: HTTP_NOT_FOUND,
  [ERR_WAITING_NEEDS_BLOCKER]: HTTP_BAD_REQUEST,
  [ERR_BLOCKER_NEEDS_WAITING]: HTTP_BAD_REQUEST,
  [ERR_TASK_STARTED]: HTTP_BAD_REQUEST,
  [ERR_TICK_NEEDS_DEFER]: HTTP_BAD_REQUEST,
  [ERR_ANNOTATION_UNRESOLVED]: HTTP_BAD_REQUEST,
  [ERR_COMMAND_REFUSED]: HTTP_BAD_REQUEST,
  [ERR_INVALID_BUCKET]: HTTP_BAD_REQUEST,
  [ERR_INVALID_STAGE]: HTTP_BAD_REQUEST,
  [ERR_INVALID_MOVE]: HTTP_BAD_REQUEST,
  [ERR_INVALID_WINDOW]: HTTP_BAD_REQUEST,
  [ERR_EMPTY_SPEC]: HTTP_BAD_REQUEST,
  [ERR_BULK_TOO_LARGE]: HTTP_BAD_REQUEST,
  [ERR_NOT_FLOW_TASK]: HTTP_BAD_REQUEST,
  [ERR_INVALID_BLOCKER]: HTTP_BAD_REQUEST,
  [ERR_STAGE_NOT_EDITABLE]: HTTP_BAD_REQUEST,
  [ERR_INVALID_PROJECT]: HTTP_BAD_REQUEST,
  [ERR_PROJECT_EXISTS]: HTTP_CONFLICT,
  [ERR_CONTEXT_EXISTS]: HTTP_CONFLICT,
  [ERR_CONTEXT_NOT_FOUND]: HTTP_NOT_FOUND,
};

// A flowTasks() row as a task record, keeping the service's blocked marker.
function toFlowRecord(tw) {
  return { ...toTaskRecord(tw), blocked: tw.blocked };
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function parseNewProjectMeta(body) {
  const meta = { outcome: body.outcome?.trim() || null };
  if (body.status !== undefined) meta.status = parseProjectStatus(body.status);
  if (body.reviewCadenceDays !== undefined) meta.reviewCadenceDays = parseReviewCadenceDays(body.reviewCadenceDays);
  return meta;
}

function parseProjectEdit(body) {
  return {
    outcome: body.outcome,
    status: body.status === undefined ? undefined : parseProjectStatus(body.status),
    reviewCadenceDays: body.reviewCadenceDays === undefined ? undefined : parseReviewCadenceDays(body.reviewCadenceDays),
    markReviewedNow: body.markReviewedNow,
  };
}

function parseProjectStatus(status) {
  if (!PROJECT_STATUSES.includes(status)) {
    throw httpError(HTTP_BAD_REQUEST, `status must be one of ${PROJECT_STATUSES.join(', ')}`);
  }
  return status;
}

function parseReviewCadenceDays(days) {
  if (!Number.isInteger(days) || days < 1) {
    throw httpError(HTTP_BAD_REQUEST, 'reviewCadenceDays must be a whole number of days, at least 1');
  }
  return days;
}

// `work` is absent for a project with no open tasks.
function toProjectListRow(project, work) {
  const { tasks: _omit, ...rest } = project;
  return { ...rest, openTasks: work?.count ?? 0, buckets: work?.buckets ?? emptyBuckets() };
}

function mergeArchivedMetaOnly(withTasks, projectMeta) {
  const listed = new Set(withTasks.map((p) => p.project));
  const metaOnly = Object.entries(projectMeta)
    .filter(([slug, meta]) => meta.archivedAt && !listed.has(slug))
    .map(([slug]) => ({ project: slug, count: 0 }));
  return [...withTasks, ...metaOnly].sort((a, b) => a.project.localeCompare(b.project));
}

function toCreatedProjectView(project, created, nextAction) {
  return {
    id: project,
    name: created.name,
    outcome: created.outcome,
    status: created.status,
    reviewCadenceDays: created.reviewCadenceDays,
    nextAction: nextAction ? { id: nextAction.uuid, title: nextAction.description } : null,
  };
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
    // every caller inherits them — don't re-add them locally. Note the clear is
    // only implicit: a body that names `waitingOn` while `status` leaves waiting
    // is refused by the service (ERR_BLOCKER_NEEDS_WAITING → 400), not trimmed.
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
  // Handed through only so TaskService.modify refuses it (400): the stage moves
  // with its bucket, via POST /tasks/:id/flowstage, never by an edit.
  set('flowstage', body.flowStage);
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
  // of the state tags a bucket move clears (a deferUntil clear can remove it
  // too), so without this the removal would cancel the add.
  const finalRemove = removeTags.filter((t) => !addTags.includes(t));
  if (addTags.length) spec.addTags = addTags;
  if (finalRemove.length) spec.removeTags = finalRemove;
  return spec;
}

// A PATCH `status` must be one the API knows. buildModifySpec skips any status
// that is not a bucket, so an unknown one used to answer 200 with nothing
// written — which is how `status: 'reference'` read as saved before it was a
// bucket.
function assertKnownStatus(body) {
  const known = Object.values(STATUS);
  if (body.status === undefined || known.includes(body.status)) return;
  throw httpError(HTTP_BAD_REQUEST, `status must be one of ${known.join(', ')}`);
}

// A bulk body's `status` must be a bucket move. PATCH handles done/dropped
// outside the modify spec, which a bulk apply has no path for, so they are
// refused here rather than silently dropped by buildModifySpec.
function assertBulkStatus(body) {
  if (body.status === undefined || STATUS_TO_TAG[body.status]) return;
  throw httpError(
    HTTP_BAD_REQUEST,
    `bulk status must be one of ${Object.keys(STATUS_TO_TAG).join(', ')}`,
  );
}

function assertUuidList(uuids) {
  if (Array.isArray(uuids)) return;
  throw httpError(HTTP_BAD_REQUEST, 'uuids must be an array of task uuids');
}

// A bulk result with its task as a /api/v1 record, like every other route.
function toBulkResultRecord(result) {
  return result.ok ? { ...result, task: toTaskRecord(result.task) } : result;
}

// A move event keeps the placement as asked, anchor included.
function movePlacement({ before, after }) {
  return before != null ? { before } : { after };
}

function isReadThroughList(q) {
  return q.status === STATUS.DONE || q.active === QUERY_TRUE
    || q.completed_after !== undefined || q.completed_before !== undefined;
}

function toListQuery(q) {
  return {
    status: q.status === STATUS.DONE ? TW_STATUS.COMPLETED : TW_STATUS.PENDING,
    active: q.active === QUERY_TRUE,
    completedAfter: q.completed_after,
    completedBefore: q.completed_before,
  };
}

function filterTaskRecords(records, q) {
  let items = records;
  if (q.status) items = items.filter((t) => t.status === q.status);
  if (q.context) items = items.filter((t) => t.context === q.context);
  if (q.project_id) items = items.filter((t) => t.projectId === q.project_id);
  else if (q.include_unscoped === QUERY_TRUE) items = items.filter((t) => !t.projectId);
  // A leading prefix, like list_tasks — Taskwarrior left-matches `gtdparent:`.
  if (q.gtdparent) items = items.filter((t) => (t.parentTaskId || '').startsWith(q.gtdparent));
  if (q.due_before) items = items.filter((t) => t.dueAt && t.dueAt < q.due_before);
  items = applyCapacityFilters(items, q);
  const tagFilter = [].concat(q.tag || []);
  if (tagFilter.length) items = items.filter((t) => tagFilter.every((tag) => t.tags.includes(tag)));
  return filterBySearchTerms(items, q.search);
}

// A repeated `search` keeps a record matching any of its terms.
function filterBySearchTerms(items, search) {
  const needles = [].concat(search || []).map((term) => String(term).toLowerCase());
  if (!needles.length) return items;
  return items.filter((t) => needles.some((needle) =>
    t.title.toLowerCase().includes(needle) ||
    (t.notes || '').toLowerCase().includes(needle)));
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

  // Done, started and windowed reads go through TaskService.list, the read behind
  // list_tasks, so both transports agree on what "started" and "completed in a window" mean.
  const loadTaskRecords = async (q) =>
    (isReadThroughList(q) ? loadListedRecords(q) : loadAwakePendingRecords());

  const loadListedRecords = async (q) => {
    const records = (await tasks.list(toListQuery(q))).map(toTaskRecord);
    return q.status === STATUS.DONE ? records : awakeRecords(records, Date.now());
  };

  const loadAwakePendingRecords = async () => awakeRecords(await pendingRecords(), Date.now());

  const getOne = async (id) => {
    const [tw] = await tasks.export([TW_CONTEXT_NONE, id]);
    return tw ? toTaskRecord(tw) : null;
  };

  const validateContext = (contexts, value) => {
    if (value == null || value === '') return;
    const active = contexts.filter((c) => !c.archivedAt).map((c) => c.label);
    if (active.length && !active.includes(value)) {
      throw httpError(HTTP_BAD_REQUEST, `unknown context: ${value}`);
    }
  };

  // Thin adapter onto the sidecar's typed appendEvent, keeping the positional
  // (taskId, projectId, type, payload) call shape every write route uses.
  const appendEvent = (taskId, projectId, type, payload = {}) =>
    sidecar.appendEvent({ taskId, projectId, type, payload });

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

  r.get('/tasks/reference', asyncRoute(async (_req, res) => {
    // TaskService.reference — the same reading as the list_reference tool and
    // the dashboard's reference bucket.
    const items = (await tasks.reference()).map(toTaskRecord);
    res.json({ count: items.length, items });
  }));

  r.get('/tasks/ready', asyncRoute(async (req, res) => {
    const now = Date.now();
    const context = req.query.context || undefined;
    res.json(applyCapacityFilters(readyTasks(await pendingRecords(), now, context), req.query));
  }));

  r.get('/tasks/today', asyncRoute(async (_req, res) => {
    const now = Date.now();
    const settings = await sidecar.getSettings();
    const records = await pendingRecords();
    res.json({
      inboxCount: inboxCount(records, now),
      ready: readyTasks(records, now, settings.defaultContext || undefined),
      overdue: overdueTasks(records, now),
    });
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
    res.status(HTTP_CREATED).json(tasks.titleAdvisory(record, description));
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
    res.status(HTTP_CREATED).json(tasks.titleAdvisory(record, description));
  }));

  // Clarify: sort an inbox task into a bucket (TaskService CLARIFY_BUCKETS). Parity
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

  // One event per task the apply actually changed; a refused uuid has no edit
  // to record.
  const recordBulkEvents = async (results, body) => {
    for (const { uuid, ok } of results) {
      if (ok) await appendEvent(uuid, null, EVENT_BULK_MODIFIED, { changes: Object.keys(body) });
    }
  };

  // Bulk modify, step one: the { uuid, description } rows a filter matches.
  // Parity for preview_bulk_modify. The body is TaskService.list's filter
  // (status here is the Taskwarrior status — pending/completed/all).
  r.post('/tasks/bulk/preview', json, asyncRoute(async (req, res) => {
    res.json(await tasks.bulkPreview(req.body ?? {}));
  }));

  // Bulk modify, step two: one change applied to the exact uuids previewed.
  // Parity for bulk_modify_tasks. The change uses the PATCH body's field names
  // (via buildModifySpec); per-uuid refusals come back in the 200 body, since
  // the rest of the batch still landed.
  r.post('/tasks/bulk', json, asyncRoute(async (req, res) => {
    const { uuids, ...body } = req.body ?? {};
    assertUuidList(uuids);
    assertBulkStatus(body);
    if (body.context !== undefined) validateContext(await sidecar.getContexts(), body.context);
    const results = await tasks.bulkModify(uuids, buildModifySpec(body));
    await recordBulkEvents(results, body);
    res.json(results.map(toBulkResultRecord));
  }));

  // The store's ordered flow stages and how each files a task, from the
  // service. Parity for list_flow_stages.
  r.get('/flow/stages', asyncRoute(async (_req, res) => {
    res.json(await tasks.flowConfig());
  }));

  // Every staged task as a record, grouped by stage in flow order, each with
  // its blocked marker. Parity for list_flow_tasks; TaskService.flowTasks owns
  // the grouping, the statuses read and the stage check. An empty query value
  // is no filter, like the board's ?card=.
  r.get('/flow/tasks', asyncRoute(async (req, res) => {
    const { gtdparent, project, stage } = req.query;
    const { stages } = await tasks.flowTasks({
      gtdparent: gtdparent || undefined,
      project: project || undefined,
      stage: stage || undefined,
    });
    res.json({ stages: stages.map(({ stage: s, tasks: rows }) => ({ stage: s, tasks: rows.map(toFlowRecord) })) });
  }));

  // Parity for get_flow_progress.
  r.get('/flow/progress', asyncRoute(async (req, res) => {
    const { project } = req.query;
    if (!project) throw httpError(HTTP_BAD_REQUEST, 'project is required');
    res.json(await tasks.flowProgress({ project }));
  }));

  r.get('/tasks', asyncRoute(async (req, res) => {
    res.json(filterTaskRecords(await loadTaskRecords(req.query), req.query));
  }));

  // GET one task by uuid (full or leading prefix). Registered after the literal
  // /tasks/* GETs above so it can't shadow them. Goes through the validated
  // TaskService.get (not the unguarded export) so a `:id` like `project:demo`
  // matches nothing rather than being lexed as a filter. A prefix that resolves
  // to more than one returns the first; nothing matched is a 404.
  r.get('/tasks/:id', asyncRoute(async (req, res) => {
    const [tw] = await tasks.get(req.params.id);
    if (!tw) throw httpError(HTTP_NOT_FOUND, 'task not found');
    res.json(toTaskRecord(tw));
  }));

  // A card's child tasks in chain order, with its progress. Parity for
  // list_children; TaskService.children owns the ordering, the done count and
  // the not-found (-> 404) for a card that does not resolve.
  r.get('/tasks/:id/children', asyncRoute(async (req, res) => {
    const { card, children, progress } = await tasks.children(req.params.id);
    res.json({ card: toTaskRecord(card), children: children.map(toTaskRecord), progress });
  }));

  r.post('/tasks', json, asyncRoute(async (req, res) => {
    const title = (req.body?.title || '').trim();
    if (!title) throw httpError(HTTP_BAD_REQUEST, 'title is required');
    const tw = await tasks.add(title, { tags: ['in'] });
    const record = toTaskRecord(tw);
    await appendEvent(record.id, null, EVENT_CREATED, { title });
    res.status(HTTP_CREATED).json(tasks.titleAdvisory(record, title));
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

    assertKnownStatus(body);
    if (body.context !== undefined) {
      validateContext(await sidecar.getContexts(), body.context);
    }

    // Edits apply before either terminal transition, so a refused field (the
    // flow stage) answers 400 instead of being dropped along with the task.
    let tw = await tasks.modify(id, buildModifySpec(body));
    if (body.status === STATUS.DROPPED) {
      tw = await tasks.delete(id);
      await appendEvent(id, null, EVENT_DROPPED, {});
      return res.json(toTaskRecord(tw));
    }

    if (body.status === STATUS.DONE) tw = await tasks.done(id);
    await recordPatchEvent(id, body, current);
    res.json(tasks.titleAdvisory(toTaskRecord(tw), body.title));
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

  // Move a task to the Tickler: tag `tick` and set wait+due to the picked date.
  // A future `wait` parks the task out of the pending set until the date, so it
  // drops off every list until then. The task's bucket tag is left in place —
  // `tick` defers a state rather than replacing it, so the task returns to the
  // bucket it came from — unless the body names a `bucket` (plus `waitingOn`
  // for waiting) to re-file it there first. Distinct from Someday (dateless).
  // A date (YYYY-MM-DD) is required.
  //
  // Parity for the set_tickler tool. This is the ONLY route for the operation —
  // a second copy lived at POST /gtd/tickle (same service call, same event, uuid
  // in the body) that only the service tests ever reached; it is gone.
  r.post('/tasks/:id/tickler', json, asyncRoute(async (req, res) => {
    const date = (req.body?.date || '').trim();
    if (!ISO_DATE.test(date)) throw httpError(HTTP_BAD_REQUEST, 'a date (YYYY-MM-DD) is required');
    const current = await getOne(req.params.id);
    if (!current) throw httpError(HTTP_NOT_FOUND, 'task not found');
    const { bucket, waitingOn } = req.body ?? {};
    const tw = await tasks.tickle(req.params.id, { date, bucket, waitingOn });
    await appendEvent(req.params.id, null, EVENT_DEFERRED, { deferUntil: date, bucket: bucket ?? null });
    res.json(toTaskRecord(tw));
  }));

  // Move a task along the coding-work flow: the stage plus the bucket it
  // implies. Parity for set_flowstage; TaskService.setFlowStage owns the map,
  // the guards and the not-found. A merged task is completed, so the log gets
  // the completion too.
  r.post('/tasks/:id/flowstage', json, asyncRoute(async (req, res) => {
    const stage = req.body?.stage;
    const tw = await tasks.setFlowStage(req.params.id, stage);
    await appendEvent(tw.uuid, null, EVENT_FLOWSTAGE_SET, { stage });
    if (tw.status === TW_STATUS.COMPLETED) await appendEvent(tw.uuid, null, EVENT_COMPLETED, {});
    res.json(toTaskRecord(tw));
  }));

  // Mark a flow task blocked on someone, its stage kept. Parity for
  // block_flow_task; TaskService.blockFlowTask owns the guards and the note.
  r.post('/tasks/:id/flowstage/block', json, asyncRoute(async (req, res) => {
    const { on, note } = req.body ?? {};
    const tw = await tasks.blockFlowTask(req.params.id, { on, note });
    await appendEvent(tw.uuid, null, EVENT_FLOW_BLOCKED, { stage: tw.flowstage, on: tw.waitingon });
    res.json(toTaskRecord(tw));
  }));

  // Clear a flow task's blocker by re-applying its stage. Parity for
  // unblock_flow_task.
  r.post('/tasks/:id/flowstage/unblock', json, asyncRoute(async (req, res) => {
    const tw = await tasks.unblockFlowTask(req.params.id);
    await appendEvent(tw.uuid, null, EVENT_FLOW_UNBLOCKED, { stage: tw.flowstage });
    res.json(toTaskRecord(tw));
  }));

  // Place a task directly above or below an anchor in the work order. Parity
  // for move_task; TaskService.move owns the placement rules, the not-founds
  // and the ranks.
  r.post('/tasks/:id/move', json, asyncRoute(async (req, res) => {
    const { before, after } = req.body ?? {};
    const tw = await tasks.move(req.params.id, { before, after });
    await appendEvent(tw.uuid, null, EVENT_MOVED, movePlacement({ before, after }));
    res.json(toTaskRecord(tw));
  }));

  // Same split as recordPatchEvent: a move out of the inbox is a clarify, out of
  // any other bucket a status change.
  const recordStartEvents = async (id, before, record) => {
    await appendEvent(id, null, EVENT_STARTED, {});
    if (!before || before.status === record.status) return;
    const type = before.status === STATUS.INBOX ? EVENT_CLARIFIED : EVENT_STATUS_CHANGED;
    await appendEvent(id, null, type, { from: before.status, to: record.status });
  };

  // Toggle Taskwarrior's active timer. Parity for start_task / stop_task. A
  // missing task 404s like the other :id write routes. The bucket is read first
  // because TaskService.start promotes a parked task, and a promotion the event
  // log never recorded would be a move with no history.
  r.post('/tasks/:id/start', json, asyncRoute(async (req, res) => {
    const before = await getOne(req.params.id);
    const tw = await tasks.start(req.params.id);
    if (!tw) throw httpError(HTTP_NOT_FOUND, 'task not found');
    const record = toTaskRecord(tw);
    await recordStartEvents(req.params.id, before, record);
    res.json(record);
  }));

  r.post('/tasks/:id/stop', json, asyncRoute(async (req, res) => {
    const tw = await tasks.stop(req.params.id);
    if (!tw) throw httpError(HTTP_NOT_FOUND, 'task not found');
    await appendEvent(req.params.id, null, EVENT_STOPPED, {});
    res.json(toTaskRecord(tw));
  }));

  // Bring a completed or dropped task back to pending. Parity for reopen_task;
  // the semantics (keep the closing tags, or re-file into `bucket`) live in
  // TaskService.reopen.
  r.post('/tasks/:id/reopen', json, asyncRoute(async (req, res) => {
    const { bucket, waitingOn } = req.body ?? {};
    const tw = await tasks.reopen(req.params.id, { bucket, waitingOn });
    await appendEvent(req.params.id, null, EVENT_REOPENED, { bucket: bucket ?? null });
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
  const loadArchivedSlugs = async () => (await tasks.projects({ archived: true })).map((p) => p.project);
  const recordProjectEvent = (type, result) =>
    appendEvent(null, result.project, type, { tasks: result.tasks, series: result.series });
  const assertNoProjectMeta = async (name) => {
    if ((await sidecar.getProjects())[name]) throw httpError(HTTP_CONFLICT, `project ${name} already exists`);
  };

  r.get('/projects', asyncRoute(async (_req, res) => {
    const now = Date.now();
    const [projectMeta, records, open, archived] = await Promise.all([
      sidecar.getProjects(), pendingRecords(), tasks.projects(), loadArchivedSlugs(),
    ]);
    const openBySlug = new Map(open.map((p) => [p.project, p]));
    const projects = allProjectSlugs(projectMeta, records, archived).map((slug) =>
      toProjectListRow(buildProject(slug, projectMeta, records, now), openBySlug.get(slug)));
    res.json(projects);
  }));

  // Parity for list_projects { archived: true }. Registered ahead of
  // /projects/:id, which would otherwise take "archived" as a slug.
  r.get('/projects/archived', asyncRoute(async (_req, res) => {
    const [withTasks, projectMeta] = await Promise.all([tasks.projects({ archived: true }), sidecar.getProjects()]);
    res.json(mergeArchivedMetaOnly(withTasks, projectMeta));
  }));

  // Parity for archive_project / restore_project.
  const setProjectArchived = async (slug, archived) => {
    const result = archived ? await tasks.archiveProject(slug) : await tasks.restoreProject(slug);
    const rows = await sidecar.setProjectArchived(result.project, archived);
    if (!result.tasks && !result.series && !rows) throw httpError(HTTP_NOT_FOUND, `no project ${result.project}`);
    await recordProjectEvent(archived ? EVENT_PROJECT_ARCHIVED : EVENT_PROJECT_RESTORED, result);
    return result;
  };

  r.post('/projects/:id/archive', asyncRoute(async (req, res) => {
    res.json(await setProjectArchived(req.params.id, true));
  }));

  r.post('/projects/:id/restore', asyncRoute(async (req, res) => {
    res.json(await setProjectArchived(req.params.id, false));
  }));

  r.get('/projects/:id', asyncRoute(async (req, res) => {
    const now = Date.now();
    const projectMeta = await sidecar.getProjects();
    const records = await pendingRecords();
    res.json(buildProject(req.params.id, projectMeta, records, now));
  }));

  // The name is checked against both stores before either is written, so a
  // refused name leaves neither half behind.
  r.post('/projects', json, asyncRoute(async (req, res) => {
    const body = req.body || {};
    const meta = parseNewProjectMeta(body);
    const name = String(body.name ?? '').trim();
    await assertNoProjectMeta(name);
    const { project, nextAction } = await tasks.createProject(name, { nextAction: body.nextAction });
    const created = await sidecar.createProject({ name: project, ...meta });
    res.status(HTTP_CREATED).json(toCreatedProjectView(project, created, nextAction));
  }));

  // Tasks move before the metadata, so a name TaskService refuses leaves both
  // halves as they were.
  const renameProjectTasks = async (slug, name) => {
    if (!name || name === slug) return null;
    await assertNoProjectMeta(name);
    return (await tasks.renameProject(slug, name)).to;
  };

  r.patch('/projects/:id', json, asyncRoute(async (req, res) => {
    const slug = req.params.id;
    const body = req.body || {};
    const edit = parseProjectEdit(body);
    const renamedTo = await renameProjectTasks(slug, body.name);
    res.json(await sidecar.updateProject(slug, { ...edit, renamedTo }));
  }));

  // =========================================================================
  // CONTEXTS — sidecar only
  // =========================================================================
  const contextView = (c) => ({ id: c.id, label: c.label, sortOrder: c.sortOrder, archivedAt: c.archivedAt ?? null });

  r.get('/contexts', asyncRoute(async (req, res) => {
    const includeArchived = req.query.include_archived === QUERY_TRUE;
    const list = (await sidecar.getContexts())
      .filter((c) => includeArchived || !c.archivedAt)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(contextView);
    res.json(list);
  }));

  r.post('/contexts', json, asyncRoute(async (req, res) => {
    const label = (req.body?.label || '').trim();
    if (!label) throw httpError(HTTP_BAD_REQUEST, 'label is required');
    res.status(HTTP_CREATED).json(contextView(await sidecar.createContext({ label })));
  }));

  r.patch('/contexts/:id', json, asyncRoute(async (req, res) => {
    const body = req.body || {};
    const updated = await sidecar.updateContext(req.params.id, {
      label: body.label,
      sortOrder: body.sortOrder,
      archived: body.archived,
    });
    res.json(contextView(updated));
  }));

  // =========================================================================
  // SETTINGS
  // =========================================================================
  r.get('/settings', asyncRoute(async (_req, res) => {
    res.json(await sidecar.getSettings());
  }));

  r.patch('/settings', json, asyncRoute(async (req, res) => {
    // setSettings owns the allow-list — it writes only the known thresholds.
    res.json(await sidecar.setSettings(req.body || {}));
  }));

  // =========================================================================
  // REVIEWS — weekly. Frontend reads report.{inboxCount, agingInbox,
  // agingWaiting, agingSomeday, stuckProjects, overdueProjects}.
  // =========================================================================
  r.get('/reviews/weekly', asyncRoute(async (_req, res) => {
    const now = Date.now();
    const [s, projectMeta] = await Promise.all([sidecar.getSettings(), sidecar.getProjects()]);
    const records = await pendingRecords();
    const visible = awakeRecords(records, now);

    const inbox = visible.filter((t) => t.status === STATUS.INBOX);
    const agingInbox = agingOf(visible, STATUS.INBOX, s.inboxAgeThresholdDays, now);
    const agingWaiting = agingOf(visible, STATUS.WAITING, s.waitingAgeThresholdDays, now);
    const agingSomeday = agingOf(visible, STATUS.SOMEDAY, s.somedayAgeThresholdDays, now);

    const projects = allProjectSlugs(projectMeta, records, await loadArchivedSlugs())
      .map((slug) => buildProject(slug, projectMeta, records, now));
    const projectView = (p) => ({ id: p.id, name: p.name, status: p.status, outcome: p.outcome });
    const stuckProjects = projects.filter((p) => p.stuck).map(projectView);
    const overdueProjects = projects.filter((p) => isOverdueForReview(p, now)).map(projectView);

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
    res.json(await sidecar.getEvents({ taskId: task_id, projectId: project_id }));
  }));

  app.use('/api/v1', r);
}
