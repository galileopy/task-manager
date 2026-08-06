import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { registerMcp } from '@task-manager/mcp';
import {
  TaskService,
  ERR_ANNOTATION_UNRESOLVED,
  ERR_TASK_NOT_FOUND,
  ERR_WAITING_NEEDS_BLOCKER,
  ERR_TASK_STARTED,
  bucketMoveSpec,
} from '@task-manager/mcp/service';
import {
  resolveStore,
  assertStoreReady,
  assertTaskwarriorInstalled,
  describeStore,
} from '@task-manager/mcp/config';
import { TAG, TW_STATUS } from '@task-manager/shared/vocab';
import { classifyState, isDeferredFutureTw, STATE } from '@task-manager/mcp/gtd-state';
import { parseTwDate } from './gtd/serialize.mjs';
import { registerGtdApi } from './gtd/api.mjs';
import { Sidecar } from './gtd/sidecar.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
// Assets shipped WITH the code stay relative to it — these move with the
// checkout by definition. Anything that locates *data* goes through
// resolveStore instead (@task-manager/mcp/config), never through the layout.
const GTD_PUBLIC = resolve(HERE, '..', 'app');
const SHARED_DIR = resolve(HERE, '..', 'shared');
// Optional: the Task Workbench's assets, mounted under /assets when its
// directory is configured. Unset on a standalone install, where there is no
// workbench — so the mount simply does not exist rather than 404ing.
const WORKBENCH_DIR = process.env.WORKBENCH_DIR || null;
const PORT = Number(process.env.PORT || 4173);

/**
 * Loopback — the only interface this service listens on by default.
 *
 * This app has no auth, deliberately: it is single-user and local, and a login
 * in front of your own task list buys nothing. That trade is only sound while
 * "local" is literally true, so the bind address is the access control, and it
 * is stated rather than defaulted into. `app.listen(PORT)` with no host binds
 * every interface — which it used to, meaning the store was readable AND
 * writable, unauthenticated, by anything on the same network.
 */
export const LOOPBACK = '127.0.0.1';

/**
 * The interface to listen on. `HOST` overrides, so reaching your own app from a
 * phone on the same wifi stays possible — as something you chose, not as the
 * out-of-the-box posture. A blank value reads as unset: `HOST=` in a service
 * unit must not quietly widen the bind to everything.
 */
export function resolveBindHost(env = {}) {
  return env.HOST?.trim() || LOOPBACK;
}

// Card variant marking an in-progress (started) task.
const VARIANT_IN_PROGRESS = 'in-progress';
// Card variant marking a completed task (the Done page's rows).
const VARIANT_DONE = 'done';

// Dashboard state ids (frontend contract): the single-select filter buckets.
const STATE_NEXT = 'next';
const TAB_INBOX = 'inbox';
const TAB_WAITING = 'waiting';
const TAB_SOMEDAY = 'someday';
const TAB_TICKLER = 'tickler';

// Due-label severity classes.
const DUE_OVERDUE = 'overdue';
const DUE_TODAY = 'today';
const DUE_SOON = 'soon';
const DUE_LATER = 'later';

// Taskwarrior export filter for pending tasks.
const FILTER_PENDING = `status:${TW_STATUS.PENDING}`;

// HTTP status codes used by the write routes.
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;

// A tickler date is a bare calendar day (YYYY-MM-DD) from the UI date picker.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// Whole calendar days between `d` and today, positive for the future. Both
// sides are truncated to their date before subtracting: rounding the raw
// millisecond delta made the answer depend on the time of day — a task closed
// at 15:00 read as one day away and printed a date instead of "today", and a
// task due tonight read as "+1d" instead of "due today".
function daysFromToday(d, todayISO) {
  if (!d) return null;
  const startOfDay = (iso) => Date.parse(`${iso}T00:00:00Z`);
  return Math.round(
    (startOfDay(d.toISOString().slice(0, 10)) - startOfDay(todayISO)) / (24 * 3600 * 1000),
  );
}

function dueLabel(t, todayISO) {
  const d = parseTwDate(t.due);
  if (!d) return null;
  const diff = daysFromToday(d, todayISO);
  const iso = d.toISOString().slice(0, 10);
  const hhmm = d.toISOString().slice(11, 16);
  const stamp = hhmm === '00:00' ? iso : `${iso} ${hhmm}`;
  if (diff < 0) return { cls: DUE_OVERDUE, text: `overdue (due ${iso})` };
  if (diff === 0) return { cls: DUE_TODAY, text: 'due today' };
  if (diff <= 7) return { cls: DUE_SOON, text: `due ${stamp} · +${diff}d` };
  return { cls: DUE_LATER, text: `due ${stamp} · +${diff}d` };
}

function startedLabel(t, todayISO) {
  return agoLabel('started', parseTwDate(t.start), todayISO);
}

function doneLabel(t, todayISO) {
  return agoLabel('done', parseTwDate(t.end), todayISO);
}

// "<verb> today / yesterday / Nd ago / <date>" for a timestamp in the past.
function agoLabel(verb, d, todayISO) {
  if (!d) return null;
  const diff = daysFromToday(d, todayISO);
  if (diff === 0) return `${verb} today`;
  if (diff === -1) return `${verb} yesterday`;
  if (diff < 0 && diff >= -7) return `${verb} ${-diff}d ago`;
  return `${verb} ${d.toISOString().slice(0, 10)}`;
}

function prettyUrl(u) {
  const li = /linear\.app\/[^/]+\/issue\/([A-Z]+-\d+)/.exec(u);
  if (li) return li[1];
  const mr = /merge_requests\/(\d+)/.exec(u);
  if (mr) return `MR !${mr[1]}`;
  const pr = /github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/.exec(u);
  if (pr) return `${pr[1]}#${pr[2]}`;
  return u.length > 60 ? u.slice(0, 57) + '…' : u;
}

function escape(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Render a short freeform string (an annotation or a note) as a safe inline
// HTML fragment: escape-first (no raw HTML survives), then a small markdown
// subset — links `[text](url)`, bare-URL autolink, `**bold**`, `*italic*`,
// `` `code` ``, and newline → <br>. Link hrefs are restricted to http/https
// (a `javascript:`/`data:` URL never matches), so the output is safe to splice
// through the <inner-html> element. Anchors are stashed before the bold/italic/
// code passes so a URL is never re-processed inside its own href.
function mdInline(s) {
  let out = escape(s);
  const stash = [];
  const keep = (html) => `\x00${stash.push(html) - 1}\x00`;
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_, text, url) => keep(`<a href="${url}">${text}</a>`),
  );
  out = out.replace(/(https?:\/\/[^\s<]+)/g, (u) => keep(`<a href="${u}">${prettyUrl(u)}</a>`));
  out = out
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\n/g, '<br>');
  return out.replace(/\x00(\d+)\x00/g, (_, i) => stash[+i]);
}

// Block-level render for a multi-paragraph note: a blank line starts a new
// <p>; single newlines inside a paragraph stay soft breaks (mdInline → <br>).
// Used for the notes field so long notes read as spaced paragraphs.
function mdBlock(s) {
  return String(s)
    .split(/\n[ \t]*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${mdInline(p)}</p>`)
    .join('');
}

function stripPrefix(desc) {
  return desc.replace(/^\+SA-\d+\s+/, '').replace(/\s+\+SA-\d+$/, '');
}

function shortUuid(uuid) {
  return uuid.slice(-4);
}

// `includeStatePills` is false for a completed row: a "next"/"waiting"/"someday"
// badge on closed work describes a bucket the task has already left.
function buildPills(t, extras, includeStatePills = true) {
  const pills = [...extras];
  if (t.project) pills.push({ cls: 'project', text: t.project });
  const tags = (t.tags || []).filter(Boolean);
  const reserved = new Set([TAG.NEXT, TAG.WAITING, TAG.SOMEDAY, TAG.IN, TAG.LEGACY]);
  for (const tag of tags) {
    if (reserved.has(tag)) continue;
    pills.push({ cls: '', text: tag });
  }
  if (!includeStatePills) return pills;
  for (const tag of tags) {
    if (tag === TAG.WAITING) pills.push({ cls: 'warning', text: 'waiting' });
    else if (tag === TAG.SOMEDAY) pills.push({ cls: '', text: 'someday' });
    else if (tag === TAG.NEXT) pills.push({ cls: '', text: 'next' });
  }
  return pills;
}

function decorateTask(t, todayISO, variant = '') {
  // A completed task's due date is history: an overdue/today label on a row
  // that is already closed reads as work outstanding, so the done variant drops
  // the due labelling entirely and the meta line carries the close date instead.
  const isDone = variant === VARIANT_DONE;
  const due = isDone ? null : dueLabel(t, todayISO);
  const started = startedLabel(t, todayISO);
  const isActive = variant === VARIANT_IN_PROGRESS;

  const pills = buildPills(t, statusPills(t, due, isActive), !isDone);
  const annotations = (t.annotations || []).map((a) => mdInline(a.description));

  return {
    cardClass: cardClasses(variant, due).join(' '),
    desc: stripPrefix(t.description),
    metaBits: isDone ? doneMetaBits(t, todayISO) : metaBits(t, due, started, isActive),
    uuid: t.uuid,
    shortUuid: shortUuid(t.uuid),
    isActive,
    pills: pills.map((p) => ({ cls: p.cls, text: p.text })),
    notes: t.gtdnote ? mdBlock(t.gtdnote) : null,
    annotations,
    // Sort/label/filter fields for the single-list dashboard (client sorts and
    // filters by these). `tags` is the raw tag set so the client can offer a
    // tag filter; it excludes the tab-state tags itself.
    project: t.project || null,
    tags: (t.tags || []).filter(Boolean),
    // Who the task is blocked on, so the row's waiting form can prefill the
    // current blocker and label itself "Blocker…" rather than "Waiting…".
    // Meaningful only alongside the `waiting` tag (TaskService clears it when
    // that tag comes off), so the client keys off the tag, not this field.
    waitingOn: t.waitingon || null,
    urgency: t.urgency ?? 0,
    dueISO: parseTwDate(t.due)?.toISOString() ?? null,
    // When the task was closed — the Done page's default sort key. Null on
    // every pending row, so the row shape stays the same on both surfaces.
    doneISO: parseTwDate(t.end)?.toISOString() ?? null,
    // Lowercased haystack for the dashboard's free-text search box: the raw
    // description plus annotation text. Project and tags are searched through
    // their own dropdown filters, so they stay out of this string.
    searchText: [t.description, ...(t.annotations || []).map((a) => a.description)]
      .join('\n')
      .toLowerCase(),
  };
}

function cardClasses(variant, due) {
  const classes = ['task', variant];
  if (due?.cls === DUE_OVERDUE) classes.push('overdue');
  if (due?.cls === DUE_TODAY) classes.push('due-today');
  return classes.filter(Boolean);
}

function metaBits(t, due, started, isActive) {
  const bits = [];
  if (started && isActive) bits.push({ html: false, text: started });
  if (t.priority === 'H') bits.push({ html: false, text: 'priority H' });
  if (due) bits.push({ html: true, text: `<span class="due ${due.cls}">${escape(due.text)}</span>` });
  return bits.map((b) => (b.html ? b.text : escape(b.text)));
}

function doneMetaBits(t, todayISO) {
  const done = doneLabel(t, todayISO);
  return done ? [escape(done)] : [];
}

function statusPills(t, due, isActive) {
  const extras = [];
  if (isActive) extras.push({ cls: 'active', text: 'active' });
  if (t.priority === 'H') extras.push({ cls: 'danger', text: 'priority H' });
  if (due?.cls === DUE_OVERDUE) extras.push({ cls: 'danger', text: 'overdue' });
  if (due?.cls === DUE_TODAY) extras.push({ cls: 'warning', text: 'today' });
  return extras;
}

function sortInProgress(active, todayISO) {
  return [...active].sort((a, b) => {
    const pa = a.priority === 'H' ? 0 : 1;
    const pb = b.priority === 'H' ? 0 : 1;
    if (pa !== pb) return pa - pb;
    const score = (c) =>
      c === DUE_OVERDUE ? 0 : c === DUE_TODAY ? 1 : c === DUE_SOON ? 2 : c === DUE_LATER ? 3 : 4;
    return score(dueLabel(a, todayISO)?.cls) - score(dueLabel(b, todayISO)?.cls);
  });
}

async function partition(tasks, nowMs) {
  const [active, allPending, tickler] = await Promise.all([
    tasks.export([FILTER_PENDING, 'start.any:']),
    tasks.export([FILTER_PENDING]),
    // The tickler set, from the service — the same reading as GET
    // /api/v1/tasks/tickler and the list_tickler tool. It is not just the
    // pending export minus the sleepers: a wait-deferred task is status:waiting,
    // so it is missing from `allPending` above and would otherwise be invisible
    // on the dashboard entirely.
    tasks.tickler({ nowMs }),
  ]);
  const activeUuids = new Set(active.map((t) => t.uuid));
  const buckets = { next: [], inbox: [], waiting: [], someday: [] };
  for (const t of allPending) {
    if (activeUuids.has(t.uuid)) continue;
    // One classifier, shared with the serializer and TaskService.inbox — so a
    // topic-tagged-but-stateless task (classifyState's fallthrough) reaches the
    // inbox here too, instead of falling into no bucket (bug 1e131cf6).
    const state = classifyState(t);
    // Hold back a still-asleep tickler — it belongs in the tickler tab, not in
    // a bucket. A future `wait` already flips the row to status:waiting, so it
    // never reaches this pending loop; the case that does is a tickler dated by
    // `due` alone, which stays status:pending. Skipping it here is only safe
    // because `tasks.tickler()` above picks it up by the same date rule.
    if (state === STATE.INBOX && isDeferredFutureTw(t, nowMs)) continue;
    buckets[state].push(t);
  }
  const { next, inbox, waiting, someday } = buckets;
  return { active, next, inbox, waiting, someday, tickler };
}

async function buildViewModel(tasks) {
  const today = new Date();
  const todayISO = today.toISOString().slice(0, 10);
  const dateStr = today.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const { active, next, inbox, waiting, someday, tickler } = await partition(tasks, today.getTime());
  const activeSorted = sortInProgress(active, todayISO);

  // The four filterable buckets as flat decorated lists (no project grouping —
  // the client renders one table and sorts/filters it). Each row carries
  // project/urgency/dueISO so the client can sort by due/project/urgency and
  // filter by project, composably with the single-select state.
  const decorate = (list) => list.map((t) => decorateTask(t, todayISO));

  return {
    dateStr,
    inProgress: {
      count: activeSorted.length,
      tasks: activeSorted.map((t) => decorateTask(t, todayISO, VARIANT_IN_PROGRESS)),
    },
    states: {
      [STATE_NEXT]: decorate(next),
      [TAB_INBOX]: decorate(inbox),
      [TAB_WAITING]: decorate(waiting),
      [TAB_SOMEDAY]: decorate(someday),
      [TAB_TICKLER]: decorate(tickler),
    },
    counts: {
      [STATE_NEXT]: next.length,
      [TAB_INBOX]: inbox.length,
      [TAB_WAITING]: waiting.length,
      [TAB_SOMEDAY]: someday.length,
      [TAB_TICKLER]: tickler.length,
    },
  };
}

// The completed set only grows, so the Done page reads a window of it rather
// than the whole archive: `?days=` (0 = all time) picks the window, and the row
// count is capped — `total`/`truncated` in the payload say when the cap bit, so
// a shortened list is never mistaken for the whole window.
const DONE_DEFAULT_DAYS = 30;
const DONE_MAX_ROWS = 500;

function doneWindowDays(raw) {
  const n = Number(raw);
  if (raw === undefined || raw === '' || !Number.isFinite(n) || n < 0) return DONE_DEFAULT_DAYS;
  return Math.floor(n);
}

async function buildDoneModel(tasks, days) {
  const today = new Date();
  const todayISO = today.toISOString().slice(0, 10);
  const filter = [`status:${TW_STATUS.COMPLETED}`];
  if (days > 0) {
    const from = new Date(today.getTime() - days * 24 * 3600 * 1000);
    filter.push(`end.after:${from.toISOString().slice(0, 10)}`);
  }

  const completed = await tasks.export(filter);
  // Most recently closed first — the order the page opens on, and the order the
  // cap keeps when it bites. Taskwarrior stores `end` to the second, so two
  // tasks closed in the same second tie; uuid breaks it, otherwise the cap
  // would slice an order Taskwarrior does not guarantee.
  completed.sort(
    (a, b) =>
      String(b.end || '').localeCompare(String(a.end || '')) || a.uuid.localeCompare(b.uuid),
  );
  const rows = completed.slice(0, DONE_MAX_ROWS);

  return {
    days,
    total: completed.length,
    truncated: completed.length > rows.length,
    tasks: rows.map((t) => decorateTask(t, todayISO, VARIANT_DONE)),
  };
}

const errMessage = (err) => String(err?.message || err);

// Service-level rejections that describe a caller mistake, not a fault here.
// Anything unmapped stays a 500 and gets logged.
const SERVICE_ERROR_STATUS = {
  [ERR_TASK_NOT_FOUND]: HTTP_NOT_FOUND,
  [ERR_WAITING_NEEDS_BLOCKER]: HTTP_BAD_REQUEST,
  [ERR_TASK_STARTED]: HTTP_BAD_REQUEST,
};

function sendWriteError(res, err) {
  // An unresolvable uuid is the caller naming something that isn't there, not a
  // fault here. Answering 404 also keeps the raw CLI failure out of the body —
  // it embeds the whole `task` argv, including the absolute taskrc path.
  const status = SERVICE_ERROR_STATUS[err?.code];
  if (status) return res.status(status).json({ ok: false, error: errMessage(err) });
  console.error('task write error:', err);
  res.status(HTTP_SERVER_ERROR).json({ ok: false, error: errMessage(err) });
}

// Build the Express app around an injected TaskService + Sidecar, and return
// it WITHOUT listening — the caller decides how to bind (the entrypoint below
// on PORT; the service-test harness on an ephemeral port). This is what lets a
// test boot one real instance in-process against a disposable Taskwarrior store.
export function createApp({ tasks, sidecar }) {
  const app = express();

  // The full `tasks` service backs the MCP + write routes; the read path gets a
  // frozen read-only view of the same instance, so it structurally cannot
  // mutate tasks.
  const view = tasks.readOnly();

  // The app's own assets win; when a workbench is configured, anything not
  // found here falls through (express.static calls next() on a miss) to its
  // bundled assets.
  app.use('/assets', express.static(join(GTD_PUBLIC, 'assets')));
  if (WORKBENCH_DIR) app.use('/assets', express.static(join(WORKBENCH_DIR, 'assets')));
  app.use('/shared', express.static(SHARED_DIR));

  // MCP endpoint at POST /mcp. express.json() is scoped to that route inside
  // registerMcp, so it doesn't touch the '/' task-page render.
  registerMcp(app, { tasks });

  // Homepage data: the same view model the dashboard once rendered server-side
  // (buildViewModel — grouping/sort/labels/pills unchanged). views/dashboard.js
  // fetches this and rebuilds the DOM client-side, so the homepage is now a
  // static app page (GET / below) instead of a handlebars surface.
  app.get('/api/v1/dashboard', async (_req, res) => {
    try {
      res.json(await buildViewModel(view));
    } catch (err) {
      console.error(err);
      res.status(HTTP_SERVER_ERROR).json({ error: errMessage(err) });
    }
  });

  // Completed tasks, decorated in the same row shape as the dashboard so the
  // Done page reuses that table and its project/tag/search filters. Read-only:
  // there are no writes on a closed task from this surface.
  app.get('/api/v1/done', async (req, res) => {
    try {
      res.json(await buildDoneModel(view, doneWindowDays(req.query.days)));
    } catch (err) {
      console.error(err);
      res.status(HTTP_SERVER_ERROR).json({ error: errMessage(err) });
    }
  });

  // The .taskrc contract this store carries — version, source, missing keys.
  // Parity with the `store_contract` MCP tool. Read-only: it reports on the
  // store's configuration, and `pnpm run setup` is what changes it.
  app.get('/api/v1/contract', async (_req, res) => {
    try {
      res.json(await view.contractStatus());
    } catch (err) {
      console.error(err);
      res.status(HTTP_SERVER_ERROR).json({ error: errMessage(err) });
    }
  });

  // Homepage, folded into the app: the static dashboard page (app shell + left
  // sidebar + theme + palette), hydrated by /api/v1/dashboard above.
  app.get('/', (_req, res) => res.sendFile(join(GTD_PUBLIC, 'dashboard.html')));

  // --- Write API (full read/write `tasks`, not the read-only view) ---------
  // Mutations are POST-only (a GET could be prefetched) and take JSON bodies,
  // which forces a CORS preflight cross-origin clients can't satisfy — enough
  // CSRF cover for a loopback-only service. json() is scoped to these routes.
  const taskBody = express.json();

  app.post('/tasks', taskBody, async (req, res) => {
    const { description, project, priority, due, tags } = req.body || {};
    if (!description || !description.trim()) {
      return res.status(HTTP_BAD_REQUEST).json({ ok: false, error: 'description is required' });
    }
    try {
      const task = await tasks.add(description.trim(), { project, priority, due, tags });
      res.json({ ok: true, task });
    } catch (err) {
      sendWriteError(res, err);
    }
  });

  app.post('/tasks/:uuid/annotate', taskBody, async (req, res) => {
    const note = (req.body?.note || '').trim();
    if (!note) return res.status(HTTP_BAD_REQUEST).json({ ok: false, error: 'note is required' });
    try {
      const task = await tasks.annotate(req.params.uuid, note);
      res.json({ ok: true, task });
    } catch (err) {
      sendWriteError(res, err);
    }
  });

  // Remove an annotation, or swap its text when `replaceWith` is present. An
  // unresolvable note is the caller's mistake (400); anything else is a real
  // failure and goes through sendWriteError as a 500.
  app.post('/tasks/:uuid/denotate', taskBody, async (req, res) => {
    const note = (req.body?.note || '').trim();
    if (!note) return res.status(HTTP_BAD_REQUEST).json({ ok: false, error: 'note is required' });
    const replaceWith = (req.body?.replaceWith || '').trim();
    try {
      const task = replaceWith
        ? await tasks.replaceAnnotation(req.params.uuid, note, replaceWith)
        : await tasks.denotate(req.params.uuid, note);
      res.json({ ok: true, task });
    } catch (err) {
      if (err.code !== ERR_ANNOTATION_UNRESOLVED) return sendWriteError(res, err);
      res.status(HTTP_BAD_REQUEST).json({ ok: false, error: errMessage(err) });
    }
  });

  for (const action of ['done', 'start', 'stop']) {
    app.post(`/tasks/:uuid/${action}`, async (req, res) => {
      try {
        const task = await tasks[action](req.params.uuid);
        res.json({ ok: true, task });
      } catch (err) {
        sendWriteError(res, err);
      }
    });
  }

  // Move a task to the Someday bucket. The tag work is `bucketMoveSpec`'s — one
  // shared rule for every re-bucket, so this route can't drift from the PATCH and
  // from clarify the way it did (it used to leave `waiting` on, filing the task
  // under two buckets at once). Parking a started task is refused by the
  // service, so a stale card can't do it and this route needs no guard of its own.
  app.post('/tasks/:uuid/someday', async (req, res) => {
    try {
      const task = await tasks.modify(req.params.uuid, bucketMoveSpec(TAG.SOMEDAY));
      res.json({ ok: true, task });
    } catch (err) {
      sendWriteError(res, err);
    }
  });

  // Move a task to the Tickler: add the `tick` tag, set wait+due to the picked
  // date, and strip the working-view tags. A future `wait` flips the task out
  // of the pending set (TW 3.x), so it drops off every dashboard list until the
  // date arrives — distinct from Someday, which is dateless. A date is required.
  // Started tasks are refused by the service (stop first), same as Someday.
  app.post('/tasks/:uuid/tick', taskBody, async (req, res) => {
    const date = (req.body?.date || '').trim();
    if (!ISO_DATE.test(date)) {
      return res
        .status(HTTP_BAD_REQUEST)
        .json({ ok: false, error: 'a date (YYYY-MM-DD) is required for a tickler' });
    }
    try {
      // The defer spec (wait+due, +tick, clear the state tags) belongs to
      // TaskService.tickle, which the /api/v1 twin also calls. This route used
      // to spell it out again via modify(); two copies of one operation is how
      // they drift. The date check above stays so the SPA gets its own error
      // envelope rather than the service's raw throw.
      const task = await tasks.tickle(req.params.uuid, { date });
      res.json({ ok: true, task });
    } catch (err) {
      sendWriteError(res, err);
    }
  });

  // Promote a task to the Next bucket. Works from Inbox, Waiting, Someday, or the
  // Tickler — `bucketMoveSpec` ends any pending deferral, so a deferred task
  // actually surfaces in Next rather than staying invisible.
  app.post('/tasks/:uuid/next', async (req, res) => {
    try {
      const task = await tasks.modify(req.params.uuid, bucketMoveSpec(TAG.NEXT));
      res.json({ ok: true, task });
    } catch (err) {
      sendWriteError(res, err);
    }
  });

  // coder_c GTD frontend contract, backed by TaskService + the sidecar. Mounted
  // after the explicit routes (/, /api/v1/dashboard, /tasks writes) so none are
  // shadowed.
  registerGtdApi(app, { tasks, sidecar });

  // LAST: serve the static frontend (dashboard.html, inbox.html, views/*, base.js…).
  // index:false keeps GET / on the explicit dashboard route above rather than
  // auto-serving the dormant index.html.
  app.use(express.static(GTD_PUBLIC, { index: false }));

  return app;
}

// Entrypoint: only when run directly (`node server.mjs`, incl. the launchd
// service) do we build the real store-backed services and start listening.
// Importing this module — the service-test harness — does neither, so tests can
// construct their own store-scoped app and listen on an ephemeral port.
const isEntrypoint =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

// A misconfigured root is an operator error with a known fix, so it exits on the
// message rather than on a stack trace into config.mjs.
function locateStoreOrExit() {
  try {
    return assertStoreReady(resolveStore(process.env));
  } catch (err) {
    console.error(`\n✗ ${errMessage(err)}\n`);
    process.exit(1);
  }
}

// Same contract as locateStoreOrExit, for the dependency rather than the data:
// we require Taskwarrior, so a machine without it gets one clear line at boot
// instead of a spawn ENOENT on every request against a server that looks up.
async function requireTaskwarriorOrExit(tasks) {
  try {
    return await assertTaskwarriorInstalled(tasks);
  } catch (err) {
    console.error(`\n✗ ${errMessage(err)}\n`);
    process.exit(1);
  }
}

if (isEntrypoint) {
  // Locate the data before opening a port. A root with no store is fatal here:
  // the Sidecar treats a missing file as a fresh store (correct on a genuine
  // first run), so booting on a wrong root would come up looking healthy with
  // default settings and no event history.
  const store = locateStoreOrExit();
  const tasks = new TaskService({ taskBin: store.taskBin, taskrc: store.taskrc });
  // And the binary that reads it. Checked here rather than inside createApp:
  // the test harnesses build apps directly and must not gain a startup probe.
  const twVersion = await requireTaskwarriorOrExit(tasks);
  // JSON sidecar for GTD state Taskwarrior can't model (managed contexts,
  // settings thresholds, project metadata, event log). Backs the /api/v1 layer.
  // legacySidecarPath migrates a pre-split install off the Taskwarrior data dir
  // the first time it loads.
  const sidecar = new Sidecar(store.sidecarPath, { legacyPath: store.legacySidecarPath });
  const app = createApp({ tasks, sidecar });
  const host = resolveBindHost(process.env);
  app.listen(PORT, host, () => {
    console.log(`current-tasks server on http://localhost:${PORT}`);
    if (host !== LOOPBACK) {
      console.log(`⚠ listening on ${host}, not just loopback — this service has no auth.`);
    }
    console.log(`taskwarrior: ${twVersion} (${store.taskBin})`);
    console.log(`store: ${describeStore(store)}`);
  });
}
