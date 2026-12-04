// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { registerMcp } from '../mcp/server.mjs';
import { ERR_TASK_NOT_FOUND, TaskService } from '../mcp/services/TaskService.mjs';
import {
  resolveStore,
  assertStoreReady,
  assertTaskwarriorInstalled,
  describeStore,
} from '../mcp/config.mjs';
import { STATUS, TAG, TW_STATUS } from '../shared/vocab.js';
import { classifyState, isDeferredFutureTw, STATE } from '../mcp/services/gtd-state.mjs';
import { parseTwDate, toTaskRecord } from './gtd/serialize.mjs';
import { registerGtdApi } from './gtd/api.mjs';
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
} from './gtd/select.mjs';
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
const TAB_REFERENCE = 'reference';
const TAB_TICKLER = 'tickler';

// Due-label severity classes.
const DUE_OVERDUE = 'overdue';
const DUE_TODAY = 'today';
const DUE_SOON = 'soon';
const DUE_LATER = 'later';

// Taskwarrior export filter for pending tasks.
const FILTER_PENDING = `status:${TW_STATUS.PENDING}`;

// HTTP status codes used by the remaining JSON error responses (the read-side
// routes below; all task writes now live under /api/v1 in gtd/api.mjs).
const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;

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

// The schemes an annotation may link to: the web, and the Claude desktop app's
// session deep links (claude://claude.ai/epitaxy/local_<id>).
const LINK_SCHEME = String.raw`(?:https?|claude):\/\/`;
const MD_LINK = new RegExp(String.raw`\[([^\]]+)\]\((${LINK_SCHEME}[^\s)]+)\)`, 'g');
// Matched against escaped text, so a URL's closing angle bracket arrives as `&gt;`.
const BARE_URL = new RegExp(String.raw`${LINK_SCHEME}(?:(?!&[lg]t;)\S)+`, 'g');

// Render a short freeform string (an annotation or a note) as a safe inline
// HTML fragment: escape-first (no raw HTML survives), then a small markdown
// subset — links `[text](url)`, bare-URL autolink, `**bold**`, `*italic*`,
// `` `code` ``, and newline → <br>. Link hrefs are restricted to LINK_SCHEME
// (a `javascript:`/`data:` URL never matches), so the output is safe to splice
// through the <inner-html> element. Anchors are stashed before the bold/italic/
// code passes so a URL is never re-processed inside its own href.
function mdInline(s) {
  let out = escape(s);
  const stash = [];
  const keep = (html) => `\x00${stash.push(html) - 1}\x00`;
  out = out.replace(MD_LINK, (_, text, url) => keep(anchor(url, text)));
  out = out.replace(BARE_URL, (match) => {
    const url = trimProseTrailer(match);
    return keep(anchor(url, prettyUrl(url))) + match.slice(url.length);
  });
  out = out
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\n/g, '<br>');
  return out.replace(/\x00(\d+)\x00/g, (_, i) => stash[+i]);
}

// A web link opens in a new tab so the dashboard stays put. A claude:// link
// stays in place: the desktop app takes it, so a new tab would only be left blank.
function anchor(url, label) {
  const newTab = /^https?:/.test(url) ? ' target="_blank" rel="noopener noreferrer"' : '';
  return `<a href="${url}"${newTab}>${label}</a>`;
}

// A bare URL's match runs to the next whitespace, so it swallows the sentence
// around it: "(see https://x/y)." Peel trailing punctuation off, and a ")" only
// when the URL holds no "(" to pair it with (a Wikipedia "Foo_(bar)" keeps it).
function trimProseTrailer(url) {
  let out = url;
  while (/[.,;:!?'"]$/.test(out) || (out.endsWith(')') && hasUnpairedClose(out))) {
    out = out.slice(0, -1);
  }
  return out;
}

function hasUnpairedClose(s) {
  return s.split(')').length > s.split('(').length;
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

// Read once per response, not once per row: the flow stages cost a store read.
async function loadRowScope(tasks, now = Date.now()) {
  const { stages } = await tasks.flowConfig();
  return { todayISO: new Date(now).toISOString().slice(0, 10), flowStages: stages };
}

function decorateTask(t, { todayISO, flowStages }, variant = '') {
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
    // The coding-work flow stage, and the ordered stages it sits among. The
    // list rides on every row (not only on the payloads that have one) so the
    // shared catalog row can draw its breadcrumb on any page without each page
    // threading the list through its own model.
    flowStage: t.flowstage || null,
    flowStages,
    // The manual work order (TaskService.move). Null, not 0, until the task is
    // placed, so the client's rank sort can put unranked rows last.
    rank: t.rank ?? null,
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
  const [started, allPending, tickler] = await Promise.all([
    tasks.export([FILTER_PENDING, 'start.any:']),
    tasks.export([FILTER_PENDING]),
    // The tickler set, from the service — the same reading as GET
    // /api/v1/tasks/tickler and the list_tickler tool. It is not just the
    // pending export minus the sleepers: a wait-deferred task is status:waiting,
    // so it is missing from `allPending` above and would otherwise be invisible
    // on the dashboard entirely.
    tasks.tickler({ nowMs }),
  ]);
  // A started reference card is being timed, not worked: it holds no work, so it
  // stays in its own bucket rather than showing under In progress.
  const active = started.filter((t) => classifyState(t) !== STATE.REFERENCE);
  const activeUuids = new Set(active.map((t) => t.uuid));
  const buckets = Object.fromEntries(Object.values(STATE).map((state) => [state, []]));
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
  return { active, ...buckets, tickler };
}

async function buildViewModel(tasks) {
  const today = new Date();
  const scope = await loadRowScope(tasks, today.getTime());
  const { todayISO } = scope;
  const dateStr = today.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const { active, next, inbox, waiting, someday, reference, tickler } = await partition(
    tasks,
    today.getTime(),
  );
  const activeSorted = sortInProgress(active, todayISO);

  // The filterable buckets as flat decorated lists (no project grouping —
  // the client renders one table and sorts/filters it). Each row carries
  // project/urgency/dueISO so the client can sort by due/project/urgency and
  // filter by project, composably with the single-select state.
  const decorate = (list) => list.map((t) => decorateTask(t, scope));

  return {
    dateStr,
    // The ordered stages, so the client can render every step of a row's
    // flowStage without keeping its own copy of the list.
    flowStages: scope.flowStages,
    inProgress: {
      count: activeSorted.length,
      tasks: activeSorted.map((t) => decorateTask(t, scope, VARIANT_IN_PROGRESS)),
    },
    states: {
      [STATE_NEXT]: decorate(next),
      [TAB_INBOX]: decorate(inbox),
      [TAB_WAITING]: decorate(waiting),
      [TAB_SOMEDAY]: decorate(someday),
      // Not a dashboard chip — the Reference page reads it (BucketPage).
      [TAB_REFERENCE]: decorate(reference),
      [TAB_TICKLER]: decorate(tickler),
    },
    counts: {
      [STATE_NEXT]: next.length,
      [TAB_INBOX]: inbox.length,
      [TAB_WAITING]: waiting.length,
      [TAB_SOMEDAY]: someday.length,
      [TAB_REFERENCE]: reference.length,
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
  const scope = await loadRowScope(tasks, today.getTime());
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
    tasks: rows.map((t) => decorateTask(t, scope, VARIANT_DONE)),
  };
}

// ---------------------------------------------------------------------------
// Page view models — Today / Ready / Project detail.
//
// These render the SAME decorated row as the dashboard, so those pages reuse
// the catalog table. Selection, though, is expressed over task RECORDS (the
// `toTaskRecord` shape the /api/v1/tasks/* endpoints return) — that's where the
// GTD status, context, energy and estimate live. So each builder exports the
// raw Taskwarrior tasks once, derives the records from them, and decorates the
// raw counterpart of whatever the record-level filters selected. The filters
// themselves live in gtd/select.mjs, shared with the record endpoints; nothing
// here re-spells one.
//
// `rc.context=none` matches the record endpoints: an active Taskwarrior CLI
// context must not silently narrow an API read.
const TW_CONTEXT_NONE = 'rc.context=none';

async function pendingSnapshot(tasks) {
  const raw = await tasks.export([TW_CONTEXT_NONE, FILTER_PENDING]);
  return { records: raw.map(toTaskRecord), byUuid: new Map(raw.map((t) => [t.uuid, t])) };
}

async function buildTodayModel(tasks, sidecar) {
  const now = Date.now();
  const scope = await loadRowScope(tasks, now);
  const settings = await sidecar.getSettings();
  const { records, byUuid } = await pendingSnapshot(tasks);
  const rows = (list) => list.map((t) => decorateTask(byUuid.get(t.id), scope));

  return {
    inboxCount: inboxCount(records, now),
    ready: rows(readyTasks(records, now, settings.defaultContext || undefined)),
    overdue: rows(overdueTasks(records, now)),
  };
}

// Ready's rows carry their `record` as well: the page's edit modal writes
// fields the decorated row doesn't carry (context, energy, estimate, notes…).
// The boot lists Ready also needs (contexts, projects, settings) stay their own
// GETs — they don't change per filter change, and this endpoint refetches on
// every one.
const withRecord = (row, record) => ({ ...row, record });

async function buildReadyModel(tasks, query) {
  const now = Date.now();
  const scope = await loadRowScope(tasks, now);
  const { records, byUuid } = await pendingSnapshot(tasks);
  const selected = applyCapacityFilters(
    readyTasks(records, now, query.context || undefined),
    query,
  );
  return { tasks: selected.map((r) => withRecord(decorateTask(byUuid.get(r.id), scope), r)) };
}

async function buildProjectModel(tasks, sidecar, slug) {
  const now = Date.now();
  const scope = await loadRowScope(tasks, now);
  const projectMeta = await sidecar.getProjects();
  const { records, byUuid } = await pendingSnapshot(tasks);
  const project = buildProject(slug, projectMeta, records, now);
  return {
    ...project,
    tasks: project.tasks.map((r) => withRecord(decorateTask(byUuid.get(r.id), scope), r)),
  };
}

// The Card page's view model: the card and its chain as decorated rows, beside
// the record route GET /api/v1/tasks/:id/children. Both read TaskService.children,
// so the chain order and the progress are the service's. A completed child is
// decorated as done — it stays on the chain as progress, not as open work.
// `flowStages` is the order the page groups the chain's rows by, so the client
// keeps no copy of the list (the dashboard model carries it for the same reason).
async function buildCardModel(tasks, cardId) {
  const [scope, { card, children, progress }] = await Promise.all([loadRowScope(tasks), tasks.children(cardId)]);
  return {
    card: decorateTask(card, scope),
    progress,
    flowStages: scope.flowStages,
    tasks: children.map((t) => decorateTask(t, scope, chainVariant(t))),
  };
}

// `project` is Taskwarrior's project: filter, so subprojects are on the board.
// `cards` and `progress` ignore `card`, so the picker can switch back and the
// header stays the project's; `projects` spans the whole flow so the page can
// offer one when none is picked.
async function buildFlowModel(tasks, { project, card }) {
  const [scope, all, onProject, shown, progress] = await Promise.all([
    loadRowScope(tasks),
    tasks.flowTasks(),
    project ? tasks.flowTasks({ project }) : null,
    project && card ? tasks.flowTasks({ project, gtdparent: card }) : null,
    project ? tasks.flowProgress({ project }) : null,
  ]);
  return {
    flowStages: scope.flowStages,
    projects: listFlowProjects(all.stages),
    progress,
    cards: onProject ? await loadFlowCards(tasks, onProject.stages) : [],
    columns: buildFlowColumns(all.stages, shown ?? onProject, scope),
  };
}

// Ticket counts are the project's own, not its parent's.
function listFlowProjects(stages) {
  const counts = countFlowTickets(stages, (t) => (t.status === TW_STATUS.COMPLETED ? null : t.project));
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function countFlowTickets(stages, keyOf) {
  const counts = new Map();
  for (const t of stages.flatMap((s) => s.tasks)) {
    const key = keyOf(t);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

// A gtdparent naming no task is not a card to pick.
async function loadFlowCards(tasks, stages) {
  const counts = countFlowTickets(stages, (t) => t.gtdparent);
  const found = await Promise.all([...counts.keys()].map(async (uuid) => (await tasks.get(uuid))[0]));
  return found
    .filter(Boolean)
    .map((card) => ({
      uuid: card.uuid,
      desc: stripPrefix(card.description),
      project: card.project || null,
      count: counts.get(card.uuid),
    }))
    .sort((a, b) => a.desc.localeCompare(b.desc));
}

function buildFlowColumns(stages, board, scope) {
  return stages.map(({ stage }) => ({
    stage,
    tasks: board ? board.stages.find((s) => s.stage === stage).tasks.map((t) => buildFlowRow(t, scope)) : [],
  }));
}

function buildFlowRow(t, scope) {
  return { ...decorateTask(t, scope, chainVariant(t)), blocked: t.blocked, cardUuid: t.gtdparent || null };
}

// A started step keeps the in-progress variant, so its default button is Done.
function chainVariant(t) {
  if (t.status === TW_STATUS.COMPLETED) return VARIANT_DONE;
  return t.start ? VARIANT_IN_PROGRESS : '';
}

// The weekly review's own view model. The record route beside it
// (GET /api/v1/reviews/weekly, gtd/api.mjs) keeps returning task RECORDS for
// callers that want the raw fields; this one returns the three aging lists as
// decorated rows, so the review renders the shared catalog table and a reviewer
// can process an item in place instead of only reading it. Both read the same
// selection out of gtd/select.mjs (`agingOf`, `isOverdueForReview`), so the two
// surfaces cannot disagree about what is aging.
//
// The two project lists are project rows — the shape GET /api/v1/projects
// returns, which is what the shared ProjectTable decodes.
async function buildWeeklyReviewModel(tasks, sidecar) {
  const now = Date.now();
  const scope = await loadRowScope(tasks, now);
  const [settings, projectMeta, archived] = await Promise.all([
    sidecar.getSettings(), sidecar.getProjects(), tasks.projects({ archived: true }),
  ]);
  const { records, byUuid } = await pendingSnapshot(tasks);
  const awake = awakeRecords(records, now);
  const aging = (status, thresholdDays) =>
    agingOf(awake, status, thresholdDays, now).map((t) => decorateTask(byUuid.get(t.id), scope));

  const projects = allProjectSlugs(projectMeta, records, archived.map((p) => p.project)).map((slug) =>
    projectRow(buildProject(slug, projectMeta, records, now)),
  );

  return {
    inboxCount: inboxCount(records, now),
    agingInbox: aging(STATUS.INBOX, settings.inboxAgeThresholdDays),
    agingWaiting: aging(STATUS.WAITING, settings.waitingAgeThresholdDays),
    agingSomeday: aging(STATUS.SOMEDAY, settings.somedayAgeThresholdDays),
    stuckProjects: projects.filter((p) => p.stuck),
    overdueProjects: projects.filter((p) => isOverdueForReview(p, now)),
  };
}

// A project without its task list — the row ProjectTable renders. The tasks
// belong to the project page, not to a review summary.
const projectRow = ({ tasks: _omit, ...rest }) => rest;

const errMessage = (err) => String(err?.message || err);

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

  // The Today / Ready / Project-detail view models: the same decorated row
  // shape as /api/v1/dashboard, selected by gtd/select.mjs — so those pages
  // render the shared catalog table instead of their own card list. Read-only;
  // writes stay on /api/v1/tasks/* below.
  app.get('/api/v1/today', async (_req, res) => {
    try {
      res.json(await buildTodayModel(view, sidecar));
    } catch (err) {
      console.error(err);
      res.status(HTTP_SERVER_ERROR).json({ error: errMessage(err) });
    }
  });

  app.get('/api/v1/ready', async (req, res) => {
    try {
      res.json(await buildReadyModel(view, req.query));
    } catch (err) {
      console.error(err);
      res.status(HTTP_SERVER_ERROR).json({ error: errMessage(err) });
    }
  });

  // Singular `/project/` — the plural tree is the record API (GET
  // /api/v1/projects/:id), and this is the decorated view beside it.
  app.get('/api/v1/project/:id', async (req, res) => {
    try {
      res.json(await buildProjectModel(view, sidecar, req.params.id));
    } catch (err) {
      console.error(err);
      res.status(HTTP_SERVER_ERROR).json({ error: errMessage(err) });
    }
  });

  // Singular `/card/` — the decorated Card page view, beside the record route
  // GET /api/v1/tasks/:id/children. An unknown card is the caller's mistake.
  app.get('/api/v1/card/:id', async (req, res) => {
    try {
      res.json(await buildCardModel(view, req.params.id));
    } catch (err) {
      const notFound = err.code === ERR_TASK_NOT_FOUND;
      if (!notFound) console.error(err);
      res.status(notFound ? HTTP_NOT_FOUND : HTTP_SERVER_ERROR).json({ error: errMessage(err) });
    }
  });

  app.get('/api/v1/flow', async (req, res) => {
    try {
      res.json(await buildFlowModel(view, { project: req.query.project, card: req.query.card }));
    } catch (err) {
      console.error(err);
      res.status(HTTP_SERVER_ERROR).json({ error: errMessage(err) });
    }
  });

  // Singular `/review/` — the decorated weekly-review report, beside the record
  // route GET /api/v1/reviews/weekly.
  app.get('/api/v1/review/weekly', async (_req, res) => {
    try {
      res.json(await buildWeeklyReviewModel(view, sidecar));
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

  // All task WRITES live under /api/v1 (gtd/api.mjs) — the SPA (Api.elm) and the
  // MCP tools share that one surface, and every write there appends to the
  // sidecar event log. The legacy POST /tasks + /tasks/:uuid/* write tree that
  // used to sit here is gone; the dashboard was its last caller.
  //
  // coder_c GTD frontend contract, backed by TaskService + the sidecar. Mounted
  // after the explicit read routes (/, /api/v1/dashboard) so none are shadowed.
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
