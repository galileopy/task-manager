import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { engine } from 'express-handlebars';
import { registerMcp } from '@tasks/mcp';
import { TaskService } from '@tasks/mcp/service';
import { registerGtdApi } from './gtd/api.mjs';
import { Sidecar } from './gtd/sidecar.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
// workspace/server -> workspace -> tasks (personal data root, stays put)
const REPO_ROOT = resolve(HERE, '..', '..');
const HTML_DIR = resolve(REPO_ROOT, 'html');
// The app now lives inside the workspace, alongside this package.
const GTD_PUBLIC = resolve(HERE, '..', 'app');
const SIDECAR_PATH = resolve(REPO_ROOT, '.task', 'gtd-sidecar.json');
const PORT = Number(process.env.PORT || 4173);

// GTD-state tags Taskwarrior carries on each task.
const TAG_IN = 'in';
const TAG_NEXT = 'next';
const TAG_WAITING = 'waiting';
const TAG_SOMEDAY = 'someday';
const TAG_LEGACY = 'legacy';

// Card variant marking an in-progress (started) task.
const VARIANT_IN_PROGRESS = 'in-progress';

// Dashboard tab ids (frontend contract).
const TAB_INBOX = 'inbox';
const TAB_WAITING = 'waiting';
const TAB_SOMEDAY = 'someday';

// Due-label severity classes.
const DUE_OVERDUE = 'overdue';
const DUE_TODAY = 'today';
const DUE_SOON = 'soon';
const DUE_LATER = 'later';

// Taskwarrior export filter for pending tasks.
const FILTER_PENDING = 'status:pending';

// HTTP status codes used by the write routes.
const HTTP_BAD_REQUEST = 400;
const HTTP_SERVER_ERROR = 500;

function parseTwDate(s) {
  if (!s) return null;
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(s);
  if (!m) return null;
  return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`);
}

function daysFromToday(d, todayISO) {
  if (!d) return null;
  const t0 = new Date(todayISO + 'T00:00:00Z').getTime();
  return Math.round((d.getTime() - t0) / (24 * 3600 * 1000));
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
  const d = parseTwDate(t.start);
  if (!d) return null;
  const diff = daysFromToday(d, todayISO);
  if (diff === 0) return 'started today';
  if (diff === -1) return 'started yesterday';
  if (diff < 0 && diff >= -7) return `started ${-diff}d ago`;
  return `started ${d.toISOString().slice(0, 10)}`;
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

function urlize(s) {
  return escape(s).replace(
    /(https?:\/\/[^\s<]+)/g,
    (u) => `<a href="${u}">${prettyUrl(u)}</a>`,
  );
}

function stripPrefix(desc) {
  return desc.replace(/^\+SA-\d+\s+/, '').replace(/\s+\+SA-\d+$/, '');
}

function shortUuid(uuid) {
  return uuid.slice(-4);
}

function buildPills(t, extras) {
  const pills = [...extras];
  if (t.project) pills.push({ cls: 'project', text: t.project });
  const tags = (t.tags || []).filter(Boolean);
  const reserved = new Set([TAG_NEXT, TAG_WAITING, TAG_SOMEDAY, TAG_IN, TAG_LEGACY]);
  for (const tag of tags) {
    if (reserved.has(tag)) continue;
    pills.push({ cls: '', text: tag });
  }
  for (const tag of tags) {
    if (tag === TAG_WAITING) pills.push({ cls: 'warning', text: 'waiting' });
    else if (tag === TAG_SOMEDAY) pills.push({ cls: '', text: 'someday' });
    else if (tag === TAG_NEXT) pills.push({ cls: '', text: 'next' });
  }
  return pills;
}

function decorateTask(t, todayISO, variant = '') {
  const due = dueLabel(t, todayISO);
  const started = startedLabel(t, todayISO);
  const isActive = variant === VARIANT_IN_PROGRESS;

  const pills = buildPills(t, statusPills(t, due, isActive));
  const annotations = (t.annotations || []).map((a) => urlize(a.description));

  return {
    cardClass: cardClasses(variant, due).join(' '),
    desc: stripPrefix(t.description),
    metaBits: metaBits(t, due, started, isActive),
    uuid: t.uuid,
    shortUuid: shortUuid(t.uuid),
    isActive,
    pills: pills.map((p) => ({ cls: p.cls, text: p.text })),
    annotations,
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

function statusPills(t, due, isActive) {
  const extras = [];
  if (isActive) extras.push({ cls: 'active', text: 'active' });
  if (t.priority === 'H') extras.push({ cls: 'danger', text: 'priority H' });
  if (due?.cls === DUE_OVERDUE) extras.push({ cls: 'danger', text: 'overdue' });
  if (due?.cls === DUE_TODAY) extras.push({ cls: 'warning', text: 'today' });
  return extras;
}

function groupByProject(tasks, todayISO, variant = '') {
  const groups = new Map();
  for (const t of tasks) {
    const key = t.project || '(no project)';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, list]) => ({
      name,
      count: list.length,
      tasks: list
        .sort((a, b) => (b.urgency ?? 0) - (a.urgency ?? 0))
        .map((t) => decorateTask(t, todayISO, variant)),
    }));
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

async function partition(tasks) {
  const [active, allPending] = await Promise.all([
    tasks.export([FILTER_PENDING, 'start.any:']),
    tasks.export([FILTER_PENDING]),
  ]);
  const activeUuids = new Set(active.map((t) => t.uuid));
  const next = [];
  const inbox = [];
  const waiting = [];
  const someday = [];
  for (const t of allPending) {
    if (activeUuids.has(t.uuid)) continue;
    const tags = new Set(t.tags || []);
    if (tags.has(TAG_IN)) inbox.push(t);
    else if (tags.has(TAG_WAITING)) waiting.push(t);
    else if (tags.has(TAG_SOMEDAY)) someday.push(t);
    else if (tags.has(TAG_NEXT)) next.push(t);
  }
  return { active, next, inbox, waiting, someday };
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

  const { active, next, inbox, waiting, someday } = await partition(tasks);
  const activeSorted = sortInProgress(active, todayISO);

  const activeTab = waiting.length > 0 ? TAB_WAITING : inbox.length > 0 ? TAB_INBOX : TAB_SOMEDAY;
  const tabs = [
    { id: TAB_INBOX, label: 'Inbox', list: inbox },
    { id: TAB_WAITING, label: 'Waiting', list: waiting },
    { id: TAB_SOMEDAY, label: 'Someday', list: someday },
  ].map((t) => ({
    id: t.id,
    label: t.label,
    count: t.list.length,
    isActive: t.id === activeTab,
    isEmpty: t.list.length === 0,
    groups: groupByProject(t.list, todayISO),
  }));

  return {
    dateStr,
    inProgress: {
      count: activeSorted.length,
      tasks: activeSorted.map((t) => decorateTask(t, todayISO, VARIANT_IN_PROGRESS)),
    },
    next: {
      count: next.length,
      groups: groupByProject(next, todayISO),
    },
    tabs,
  };
}

const app = express();
app.engine(
  'hbs',
  engine({
    extname: '.hbs',
    defaultLayout: 'main',
    layoutsDir: join(HERE, 'views', 'layouts'),
    partialsDir: join(HERE, 'views', 'partials'),
    helpers: {
      join: (arr, sep) => (Array.isArray(arr) ? arr.join(sep) : ''),
      gt: (a, b) => a > b,
    },
  }),
);
app.set('view engine', 'hbs');
app.set('views', join(HERE, 'views'));

// The dashboard's own assets win; anything not found there falls through
// (express.static calls next() on a miss) to coder_c's bundled assets.
app.use('/assets', express.static(join(HTML_DIR, 'assets')));
app.use('/assets', express.static(join(GTD_PUBLIC, 'assets')));

// One TaskService instance backs both surfaces. The MCP tools get the full
// read/write service; the page gets a frozen read-only view of the same
// instance, so the render path structurally cannot mutate tasks.
const tasks = new TaskService();
const view = tasks.readOnly();

// JSON sidecar for GTD state Taskwarrior can't model (managed contexts,
// settings thresholds, project metadata, event log). Backs the /api/v1 layer.
const sidecar = new Sidecar(SIDECAR_PATH);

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

// Homepage, folded into the app: the static dashboard page (app shell + left
// sidebar + theme + palette), hydrated by /api/v1/dashboard above.
app.get('/', (_req, res) => res.sendFile(join(GTD_PUBLIC, 'dashboard.html')));

// --- Write API (full read/write `tasks`, not the read-only view) ---------
// Mutations are POST-only (a GET could be prefetched) and take JSON bodies,
// which forces a CORS preflight cross-origin clients can't satisfy — enough
// CSRF cover for a loopback-only service. json() is scoped to these routes.
const taskBody = express.json();

const errMessage = (err) => String(err?.message || err);

function sendWriteError(res, err) {
  console.error('task write error:', err);
  res.status(HTTP_SERVER_ERROR).json({ ok: false, error: errMessage(err) });
}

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

// coder_c GTD frontend contract, backed by TaskService + the sidecar. Mounted
// after the explicit routes (/, /api/v1/dashboard, /tasks writes) so none are
// shadowed.
registerGtdApi(app, { tasks, sidecar });

// LAST: serve the static frontend (dashboard.html, inbox.html, views/*, base.js…).
// index:false keeps GET / on the explicit dashboard route above rather than
// auto-serving the dormant index.html.
app.use(express.static(GTD_PUBLIC, { index: false }));

app.listen(PORT, () => {
  console.log(`current-tasks server on http://localhost:${PORT}`);
});
