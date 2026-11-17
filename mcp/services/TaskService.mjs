// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { resolveStore } from '../config.mjs';
import { contractStatus, VALUE_RENAMES } from '../contract.mjs';
import { byChainOrder } from './chain.mjs';
import { findLatestMrUrl, MrApprovals } from './MrApprovals.mjs';
import { classifyState, isDeferredFutureTw, parseTwDate, STATE } from './gtd-state.mjs';
import { withTitleWarnings } from './title.mjs';

const execFileAsync = promisify(execFile);

// Attributes a caller's `modify` spec may set/clear. Native TW attrs plus the
// GTD UDAs (note `gtdparent`, not `parent` — `parent` is a reserved core
// attribute). Anything outside this set in a spec is ignored, so the API layer
// can hand us a loose object without leaking unexpected keys onto the CLI.
const EDIT_ATTRS = [
  'description',
  'project',
  'due',
  'wait',
  'priority',
  'context',
  'estimate',
  'energy',
  'brainpower',
  'waitingon',
  'gtdnote',
  'gtdparent',
];

// The flow stage is written, but never by a caller's edit: it moves only with
// its bucket, through setFlowStage(). modify() refuses it (assertNoStage).
const STAGE_ATTR = 'flowstage';

// Every attribute the write path puts on the CLI.
const MODIFY_ATTRS = new Set([...EDIT_ATTRS, STAGE_ATTR]);

// Taskwarrior `status:` values used as filters across queries, and as the end
// state a mutation is checked against (COMMAND_GOAL). Kept local for the same
// reason as GTD_TAG below — mirrors @task-manager/shared/vocab TW_STATUS, keep
// the two in sync.
const STATUS = {
  PENDING: 'pending',
  ALL: 'all',
  WAITING: 'waiting',
  COMPLETED: 'completed',
  DELETED: 'deleted',
  RECURRING: 'recurring',
};

// GTD vocabulary the workflow verbs (capture/clarify/tickle) operate on. Kept
// local rather than importing @task-manager/shared so this service stays a
// dependency-light CLI wrapper usable as the standalone stdio MCP. Mirrors
// @task-manager/shared/vocab TAG — keep the two in sync.
const GTD_TAG = {
  IN: 'in',
  NEXT: 'next',
  WAITING: 'waiting',
  SOMEDAY: 'someday',
  REFERENCE: 'reference',
  TICK: 'tick',
  ARCHIVED: 'archived',
};
// The coding-work flow is the user's: the app only tracks a task through it.
// The ordered stages are the store's own `uda.flowstage.values` — the list
// Taskwarrior already holds `flowstage` to — and who a stage waits on is a
// `flowstage.<stage>.waitingon` setting beside it. Both are read off `_show`
// (parseFlowConfig), so a user's override after the contract block wins.
const buildUdaValuesKey = (uda) => `uda.${uda}.values`;
const FLOW_STAGES_KEY = buildUdaValuesKey(STAGE_ATTR);
const buildFlowBlockerKey = (stage) => `flowstage.${stage}.waitingon`;
// The statuses a ticket can hold while it is on the flow: open, asleep in the
// tickler (Taskwarrior `waiting`), or completed at merged. Deleted is dropped
// work, so it is not among them.
const FLOW_READ_STATUSES = [STATUS.PENDING, STATUS.WAITING, STATUS.COMPLETED];
// The mutually-exclusive bucket tags a clarify swaps between (tick is dateless
// here — a dated tickler defer goes through tickle()).
const GTD_STATE_TAGS = [GTD_TAG.IN, GTD_TAG.NEXT, GTD_TAG.WAITING, GTD_TAG.SOMEDAY, GTD_TAG.REFERENCE];
// Every state but the inbox — clarifying is what takes a task out of it.
// Exported so the clarify_task tool's schema enumerates the same list.
export const CLARIFY_BUCKETS = GTD_STATE_TAGS.filter((t) => t !== GTD_TAG.IN);
// A reopen may also send a task back to the inbox to be re-clarified. Exported
// so the reopen_task tool's schema enumerates the same list.
export const REOPEN_BUCKETS = [...GTD_STATE_TAGS];
// Closed statuses a reopen brings back; anything else is already open.
const CLOSED_STATUSES = new Set([STATUS.COMPLETED, STATUS.DELETED]);
// Taskwarrior has no reopen verb; this is its spelling as `modify` args.
const REOPEN_ARGS = [`status:${STATUS.PENDING}`, 'end:'];
// A tickler date is a bare calendar day from the picker.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
// A uuid or a leading uuid prefix: hex and dashes only, at least two chars so a
// single character can't sweep the store. Input failing this is not passed to
// the CLI as a filter (where `project:x` would be lexed as an attribute) — it
// simply matches nothing.
const UUID_PREFIX = /^[0-9a-fA-F][0-9a-fA-F-]{1,35}$/;
// The `gtdparent:` filter for a parent uuid or leading prefix — or null when the
// input is not uuid-shaped, which a reader answers as matching nothing.
function gtdparentFilter(gtdparent) {
  const parent = String(gtdparent).trim();
  return UUID_PREFIX.test(parent) ? `gtdparent:${parent}` : null;
}
const PLUS_ARCHIVED = `+${GTD_TAG.ARCHIVED}`;
const MINUS_ARCHIVED = `-${GTD_TAG.ARCHIVED}`;
const TASK_ID = /^\d+$/;
const isRcOverride = (arg) => arg.startsWith('rc.') || arg.startsWith('rc:');
// Living in export(), so every list — the service's and the server's own —
// inherits it; a read addressing one task or asking for +archived still sees one.
// The caller's terms are parenthesized, so an `or` in them cannot capture the
// exclusion.
function hideArchived(filter) {
  const seesArchived = filter.some((arg) => arg === PLUS_ARCHIVED || UUID_PREFIX.test(arg) || TASK_ID.test(arg));
  if (seesArchived) return filter;
  const terms = filter.filter((arg) => !isRcOverride(arg));
  const scoped = terms.length ? ['(', ...terms, ')'] : [];
  return [...filter.filter(isRcOverride), ...scoped, MINUS_ARCHIVED];
}
// A project and its subprojects — matched in-process, because Taskwarrior's
// `project:` filter is a prefix match (`project:api` also takes `api-utilities`).
function isInProject(task, project) {
  const p = task.project || '';
  return p === project || p.startsWith(`${project}.`);
}
// What an archive touches: open work, asleep in the tickler included.
const FILTER_OPEN = ['(', `status:${STATUS.PENDING}`, 'or', `status:${STATUS.WAITING}`, ')'];
// A recurring template still running, or one Taskwarrior deleted once its
// `until` passed — an archived series is resumed from either.
const FILTER_SERIES = ['(', `status:${STATUS.RECURRING}`, 'or', `status:${STATUS.DELETED}`, ')'];
const isSeriesTemplate = (task) => Boolean(task.recur) && !task.parent;
const FILTER_OPEN_OR_SERIES = ['(', ...FILTER_OPEN, 'or', `status:${STATUS.RECURRING}`, ')'];
// The annotation that keeps a series' own end date while archiving overwrites it.
const SERIES_UNTIL_NOTE = 'archived-until:';

// A complete uuid. A bulk apply addresses exactly the rows a preview returned,
// so a prefix — which can widen to tasks nobody previewed — is not accepted.
const FULL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The most uuids one bulk apply may touch. Each is a separate `task modify`
// run under the store lock, so an unbounded list is an unbounded request.
export const BULK_MODIFY_LIMIT = 200;
// The filter keys a bulk preview accepts — list()'s filters, without its
// shaping options (limit/offset/fields), which would hide matched rows.
const BULK_FILTER_KEYS = ['status', 'project', 'tag', 'search', 'gtdparent'];
// Spec keys modify() reads besides EDIT_ATTRS.
const TAG_SPEC_KEYS = ['tags', 'addTags', 'removeTags'];

// Taskwarrior keeps six significant digits of a numeric UDA, so a rank is only
// stored exactly as an integer within ±RANK_LIMIT. RANK_STEP spaces neighbours
// apart so a move usually writes only the task that moved: it takes the midpoint
// of the gap it lands in.
const RANK_STEP = 1024;
const RANK_LIMIT = 999999;
// The placements a move accepts — exactly one, naming the anchor uuid.
const MOVE_ANCHORS = ['before', 'after'];
// Everything a list can show: pending tasks plus wait-deferred ticklers.
const FILTER_ORDERABLE = ['(', `status:${STATUS.PENDING}`, 'or', `status:${STATUS.WAITING}`, ')'];

const hasRank = (task) => typeof task.rank === 'number';

// The work order: rank ascending, every unranked task after the ranked ones by
// urgency (highest first), uuid as the final tiebreak so the order is total.
function byWorkOrder(a, b) {
  if (hasRank(a) !== hasRank(b)) return hasRank(a) ? -1 : 1;
  return (
    (hasRank(a) ? a.rank - b.rank : 0) ||
    (b.urgency || 0) - (a.urgency || 0) ||
    a.uuid.localeCompare(b.uuid)
  );
}

// An integer strictly between two neighbours' ranks (either may be absent: the
// top or the bottom of the ranked run), or null when there is no room left and
// the run must be respread first.
function rankBetween(above, below) {
  if (above === undefined && below === undefined) return RANK_STEP;
  if (above === undefined) return openEnd(below, -1);
  if (below === undefined) return openEnd(above, 1);
  return below - above < 2 ? null : Math.floor((above + below) / 2);
}

// One step past `edge` toward the ±RANK_LIMIT bound `direction` points at. The
// step shrinks as the bound nears, and runs out (null) before crossing it.
function openEnd(edge, direction) {
  const room = RANK_LIMIT - direction * edge;
  const step = Math.min(RANK_STEP, Math.floor(room / 2));
  return step < 1 ? null : edge + direction * step;
}

// The index a moved task takes in `order`.
function gapBeside(order, anchorUuid, anchorRef, placement) {
  const at = order.findIndex((t) => t.uuid === anchorUuid);
  if (at === -1) throw invalidMove(`anchor ${anchorRef} is not on any open list`);
  return placement.before ? at : at + 1;
}

// Project a task down to a chosen set of fields (compact listing). `uuid` is
// always retained so the trimmed row is still actionable; unknown/absent keys
// are simply skipped.
function projectFields(task, fields) {
  const keep = new Set(['uuid', ...fields]);
  const out = {};
  for (const key of keep) if (key in task) out[key] = task[key];
  return out;
}

// A list shaped by an optional `fields` projection — every bucket read applies
// the same rule, so a compact row looks the same whichever list it came from.
function shapeRows(rows, fields) {
  return fields && fields.length ? rows.map((t) => projectFields(t, fields)) : rows;
}

// Marks a rejection caused by the caller naming an annotation that can't be
// resolved to exactly one — the caller's mistake, not a Taskwarrior failure. A
// transport reads `err.code` to pick its status instead of parsing the message.
export const ERR_ANNOTATION_UNRESOLVED = 'ANNOTATION_UNRESOLVED';

function annotationUnresolved(detail) {
  const err = new Error(`denotate: ${detail}`);
  err.code = ERR_ANNOTATION_UNRESOLVED;
  return err;
}

// Marks a rejection caused by the caller naming a task that does not resolve —
// again the caller's mistake, so a transport answers 404 rather than 500. A
// mutation on an unknown uuid makes the CLI exit non-zero with this on stderr.
export const ERR_TASK_NOT_FOUND = 'TASK_NOT_FOUND';

// The `task` binary itself is absent. Not a caller mistake and not our bug — the
// one dependency we require is not installed, so it needs install guidance
// rather than a stack trace. Raised by version(), which boot probes with.
export const ERR_TASKWARRIOR_MISSING = 'TASKWARRIOR_MISSING';

// Taskwarrior's own wording when a filter matches nothing on a write command.
// This one really is on stderr; the per-task refusals below are not.
const TW_NO_MATCH = 'No tasks specified.';

// A bulk apply carrying no recognized change — refused rather than run as a
// batch of no-op reads that would all report success. A bad request (400).
export const ERR_EMPTY_SPEC = 'EMPTY_SPEC';

// A bulk apply naming more than BULK_MODIFY_LIMIT uuids. A bad request (400).
export const ERR_BULK_TOO_LARGE = 'BULK_TOO_LARGE';

function emptySpec() {
  const accepted = [...TAG_SPEC_KEYS, ...EDIT_ATTRS].join(', ');
  const err = new Error(`bulk modify: no changes supplied. Pass at least one of ${accepted}`);
  err.code = ERR_EMPTY_SPEC;
  return err;
}

function bulkTooLarge(count) {
  const err = new Error(`bulk modify: ${count} uuids given, at most ${BULK_MODIFY_LIMIT} per call`);
  err.code = ERR_BULK_TOO_LARGE;
  return err;
}

function taskNotFound(uuid) {
  const err = new Error(`no task matches ${uuid}`);
  err.code = ERR_TASK_NOT_FOUND;
  return err;
}

// Marks a rejection caused by Taskwarrior refusing a command for the state the
// task is in — completing a dropped task, and the like. The task resolved and
// the store does not show what the verb asked for, so it is the caller's
// mistake and a transport answers 400.
export const ERR_COMMAND_REFUSED = 'COMMAND_REFUSED';

/**
 * The end state each mutation asks the store to hold — the verb's contract, and
 * the only sound verdict on whether that verb landed.
 *
 * The exit code answers a different question: Taskwarrior exits non-zero when
 * ANY task the filter matched was refused, while still committing the ones that
 * succeeded. So a write can land and exit 1 in the same breath.
 *
 * Verbs absent here (annotate, denotate, modify) have no single end state to
 * read back, so for them a non-zero exit stands as the failure it looks like.
 */
const COMMAND_GOAL = {
  done: (task) => task?.status === STATUS.COMPLETED,
  delete: (task) => task?.status === STATUS.DELETED,
  start: (task) => Boolean(task?.start),
  stop: (task) => task != null && !task.start,
};

/**
 * Taskwarrior reports a per-task refusal on STDOUT — "Task 1 'x' is neither
 * pending nor waiting.", "Task 1 'x' not started." — one line per task followed
 * by a count summary, and leaves stderr empty. Reading only stderr therefore
 * found nothing and the raw execFile rejection was rethrown: a bare "Command
 * failed" naming the whole argv and no reason at all.
 *
 * So the reason comes off stdout, and off nothing else. Neither the execFile
 * message nor stderr is reused — the first embeds the argv and the second the
 * resolved taskrc path, and neither belongs in a response body. The original is
 * kept as `cause` so a server log still has it.
 */
function commandRefused(command, err) {
  const [reason] = String(err?.stdout || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const refused = new Error(reason || `taskwarrior failed on \`${command}\``, { cause: err });
  // No reason on stdout means this is not a refusal but an unexpected failure,
  // so it stays uncoded and a transport answers 500.
  if (reason) refused.code = ERR_COMMAND_REFUSED;
  return refused;
}

// Marks a rejection caused by a write putting a task into the `waiting` bucket
// without naming who it is blocked on — a bad request, so a transport answers
// 400. The mirror of the blocker-clearing rule in modify().
export const ERR_WAITING_NEEDS_BLOCKER = 'WAITING_NEEDS_BLOCKER';

// Marks a rejection caused by parking a task that is still started — also a bad
// request, so a transport answers 400.
export const ERR_TASK_STARTED = 'TASK_STARTED';

// The buckets that park a task, i.e. declare it not-being-worked-on, mapped to
// how the refusal names them. `next` is absent on purpose: it is where a started
// task belongs, so promoting one is not parking it. So is `reference`: a card
// holds no work to park, and starting one (to time a resume) must not turn it
// into a next action.
const PARKING_LABELS = {
  [GTD_TAG.IN]: 'the inbox',
  [GTD_TAG.WAITING]: 'waiting',
  [GTD_TAG.SOMEDAY]: 'someday',
  [GTD_TAG.TICK]: 'the tickler',
};

const PARKING_TAGS = Object.keys(PARKING_LABELS);

// A future `wait` parks a task on its own — it is what PARKING_LABELS spells as
// the tickler — so the date counts as parking even with no parking tag on.
function isParked(task, nowMs) {
  return (task.tags || []).some((t) => PARKING_TAGS.includes(t)) || isDeferredFutureTw(task, nowMs);
}

function taskStarted(bucket) {
  const err = new Error(`stop the task before moving it to ${bucket}`);
  err.code = ERR_TASK_STARTED;
  return err;
}

function waitingNeedsBlocker() {
  const err = new Error(
    `a task moved to the ${GTD_TAG.WAITING} bucket must name a blocker (waitingon)`,
  );
  err.code = ERR_WAITING_NEEDS_BLOCKER;
  return err;
}

// Marks a rejection caused by a verb naming a bucket it cannot file into — a
// bad request, so a transport answers 400.
export const ERR_INVALID_BUCKET = 'INVALID_BUCKET';

// Marks a rejection caused by naming a flow stage outside the store's
// configured stages — a bad request, so a transport answers 400.
export const ERR_INVALID_STAGE = 'INVALID_STAGE';

function invalidStage(stages) {
  const err = new Error(`flow stage must be one of ${stages.join(', ')}, or null to leave the flow`);
  err.code = ERR_INVALID_STAGE;
  return err;
}

// Marks a rejection caused by an edit (modify / bulk / PATCH) naming the flow
// stage, which moves only together with its bucket. A bad request, so a
// transport answers 400.
export const ERR_STAGE_NOT_EDITABLE = 'STAGE_NOT_EDITABLE';

function stageNotEditable() {
  const err = new Error(
    `${STAGE_ATTR} is not an edit field — move it with set_flowstage `
    + '(REST POST /api/v1/tasks/:id/flowstage), which files the bucket with the stage; stage null leaves the flow',
  );
  err.code = ERR_STAGE_NOT_EDITABLE;
  return err;
}

// An edit spec that names the stage, even as null — clearing it is leaving the
// flow, which set_flowstage owns too.
function assertNoStage(spec) {
  if (spec[STAGE_ATTR] !== undefined) throw stageNotEditable();
}

// Marks a rejection caused by a flow verb (block/unblock) addressing a task
// that is not an open flow task — no stage, or already merged/closed. A bad
// request, so a transport answers 400.
export const ERR_NOT_FLOW_TASK = 'NOT_FLOW_TASK';

function notFlowTask(uuid, reason) {
  const err = new Error(`task ${uuid} ${reason}`);
  err.code = ERR_NOT_FLOW_TASK;
  return err;
}

// Marks a rejection caused by blocking a flow task on nobody, or on the very
// blocker its stage already waits on — neither marks it blocked. A bad request,
// so a transport answers 400.
export const ERR_INVALID_BLOCKER = 'INVALID_BLOCKER';

function invalidBlocker(reason) {
  const err = new Error(`block: ${reason}`);
  err.code = ERR_INVALID_BLOCKER;
  return err;
}

// Marks a rejection caused by a move that names no anchor, both anchors, the
// task itself, or an anchor on no open list — a bad request, so a transport
// answers 400.
export const ERR_INVALID_MOVE = 'INVALID_MOVE';

function invalidMove(reason) {
  const err = new Error(`move: ${reason}`);
  err.code = ERR_INVALID_MOVE;
  return err;
}

// Marks a rejected completion window — a bad request, so a transport answers 400.
export const ERR_INVALID_WINDOW = 'INVALID_WINDOW';

function invalidWindow(reason) {
  const err = new Error(`completion window: ${reason}`);
  err.code = ERR_INVALID_WINDOW;
  return err;
}

// Marks an archive or restore that names no project — a bad request, so a
// transport answers 400.
export const ERR_INVALID_PROJECT = 'INVALID_PROJECT';

function parseProjectName(project) {
  const name = String(project ?? '').trim();
  if (!name) throw invalidProject();
  return name;
}

function invalidProject(reason = 'archive: a project name is required') {
  const err = new Error(reason);
  err.code = ERR_INVALID_PROJECT;
  return err;
}

const NEW_PROJECT_NAME = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/;

function parseNewProjectName(project) {
  const name = String(project ?? '').trim();
  if (!NEW_PROJECT_NAME.test(name)) {
    throw invalidProject(`project name "${name}": use letters, digits, "_" and "-", with "." between a parent and its subproject`);
  }
  return name;
}

// A conflict, so a transport answers 409.
export const ERR_PROJECT_EXISTS = 'PROJECT_EXISTS';

function projectExists(name) {
  const err = new Error(`project ${name} already exists`);
  err.code = ERR_PROJECT_EXISTS;
  return err;
}

const NO_PROJECT = '(none)';

const TICKLER_BUCKET = 'tickler';

export function emptyBuckets() {
  return Object.fromEntries([...Object.values(STATE), TICKLER_BUCKET].map((b) => [b, 0]));
}

function classifyBucket(task, nowMs) {
  return isDeferredFutureTw(task, nowMs) ? TICKLER_BUCKET : classifyState(task);
}

function sortByProjectName(byProject) {
  return Object.entries(byProject).sort(([a], [b]) => a.localeCompare(b));
}

// Anything else is refused rather than handed to Taskwarrior, which would lex
// `project:x` as a filter.
const WINDOW_BOUND = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/;

function buildCompletionWindowFilter({ status, completedAfter, completedBefore }) {
  const bounds = [['end.after', completedAfter], ['end.before', completedBefore]]
    .filter(([, value]) => value !== undefined);
  if (!bounds.length) return [];
  if (status !== STATUS.COMPLETED) {
    throw invalidWindow(`it reads completed tasks only (a deleted task carries an end date too), so the status must be ${STATUS.COMPLETED}`);
  }
  for (const [, value] of bounds) assertWindowBound(value);
  return bounds.map(([attr, value]) => `${attr}:${value}`);
}

function assertWindowBound(value) {
  if (!WINDOW_BOUND.test(String(value))) throw invalidWindow(`${value} is not an ISO date (YYYY-MM-DD) or date-time (YYYY-MM-DDTHH:MM[:SS])`);
}

function toNeedles(search) {
  return [].concat(search).map((term) => String(term).toLowerCase());
}

function matchesAnyTerm(task, needles) {
  const texts = [task.description || '', ...(task.annotations || []).map((a) => a.description || '')]
    .map((text) => text.toLowerCase());
  return needles.some((needle) => texts.some((text) => text.includes(needle)));
}

function invalidBucket(verb, buckets) {
  const err = new Error(`${verb}: bucket must be one of ${[...buckets].join(', ')}`);
  err.code = ERR_INVALID_BUCKET;
  return err;
}

// Marks a rejection caused by a write naming a blocker (`waitingon`) on a task
// that does not end up in the `waiting` bucket — the field means nothing there.
// The opposite direction of ERR_WAITING_NEEDS_BLOCKER; a bad request, so a
// transport answers 400.
export const ERR_BLOCKER_NEEDS_WAITING = 'BLOCKER_NEEDS_WAITING';

function blockerNeedsWaiting() {
  const err = new Error(
    `waitingon names who a task is blocked on, so it can only be set on a task in the ` +
      `${GTD_TAG.WAITING} bucket — add the ${GTD_TAG.WAITING} tag in the same call, or drop waitingon`,
  );
  err.code = ERR_BLOCKER_NEEDS_WAITING;
  return err;
}

// Marks a rejection caused by a raw tag edit trying to ADD the tickler tag
// (`tick`) with no defer date. `tick` means "parked until a return date", so it
// is well-formed only alongside a `wait` — which set_tickler / add_tickler (and
// the REST PATCH deferUntil) set in the same write. A bare `addTags:['tick']`
// leaves a task tagged deferred with nothing to wake it, invisible on every
// list. A bad request, so a transport answers 400.
export const ERR_TICK_NEEDS_DEFER = 'TICK_NEEDS_DEFER';

function tickNeedsDefer() {
  const err = new Error(
    `the ${GTD_TAG.TICK} tag defers a task and must be set with a return date — ` +
      `use set_tickler / add_tickler (or PATCH deferUntil), not a bare tag edit`,
  );
  err.code = ERR_TICK_NEEDS_DEFER;
  return err;
}

/**
 * The one definition of "move this task to a bucket", as a `modify` spec.
 *
 * Sets the target GTD-state tag and clears the others — plus `tick` and `wait`,
 * because an explicit bucket move ends any pending deferral. Without the `wait`
 * clear the move silently does nothing visible: a future `wait` takes the task
 * out of TW's pending set, so it stays off every list and only the tickler page
 * can see it. `due` is not touched here — it is a real deadline field that
 * tickle merely reuses as its return date; `modify` drops it only when it
 * mirrors `wait` (see #withTicklerDueInvariant).
 *
 * Exported so the callers that re-bucket — clarify(), the /api/v1 PATCH, and the
 * legacy dashboard routes — share one rule instead of three hand-maintained tag
 * lists that have already drifted apart once.
 *
 * The target tag is filtered out of removeTags: modify()'s reconciliation
 * applies removals before additions, so leaving it in would cancel the add.
 */
export function bucketMoveSpec(bucket) {
  return {
    addTags: [bucket],
    removeTags: [...GTD_STATE_TAGS, GTD_TAG.TICK].filter((t) => t !== bucket),
    wait: null,
  };
}

// A caller-named bucket move, validated: the bucket must be one `verb` accepts,
// and `waiting` must name its blocker.
function checkedBucketMove(verb, buckets, bucket, waitingOn) {
  if (!buckets.includes(bucket)) throw invalidBucket(verb, buckets);
  if (bucket === GTD_TAG.WAITING && !waitingOn) throw waitingNeedsBlocker();
  const move = bucketMoveSpec(bucket);
  if (waitingOn !== undefined) move.waitingon = waitingOn;
  return move;
}

// A stage's filing as a modify spec: the bucket move plus the blocker a
// waiting stage names. The closing stage has no bucket, so it leaves every one:
// a merged ticket keeps no state tag, defer or blocker that would read as open
// work — or reopen into a wait on nobody.
function stageMoveSpec({ bucket, waitingon }) {
  if (!bucket) return { removeTags: [...GTD_STATE_TAGS, GTD_TAG.TICK], wait: null };
  return waitingon ? { ...bucketMoveSpec(bucket), waitingon } : bucketMoveSpec(bucket);
}

/**
 * The flow as a store configures it, read off `task _show`: the ordered stages
 * and how each files a task. The last stage completes the task; every other
 * stage waits on its `flowstage.<stage>.waitingon` when that names someone, and
 * is the owner's next action when it names no one. A store that declares no
 * stages has an empty flow, which refuses every stage.
 */
function parseFlowConfig(show) {
  const settings = parseShowSettings(show);
  const stages = parseValueList(settings.get(FLOW_STAGES_KEY));
  const last = stages.length - 1;
  const filing = Object.fromEntries(
    stages.map((stage, i) => [stage, buildStageFiling(i === last, settings.get(buildFlowBlockerKey(stage)))]),
  );
  return { stages, filing };
}

// By hand rather than through the contract's key pattern: a stage name may
// carry a hyphen (`self-review`), which that pattern does not admit.
function parseShowSettings(show) {
  const settings = new Map();
  for (const line of show.split('\n')) {
    const eq = line.indexOf('=');
    if (eq > 0) settings.set(line.slice(0, eq).trim(), line.slice(eq + 1).trim());
  }
  return settings;
}

function parseValueList(value) {
  return (value || '').split(',').map((v) => v.trim()).filter(Boolean);
}

function buildStageFiling(isLast, waitingon) {
  if (isLast) return { completes: true };
  return waitingon ? { bucket: GTD_TAG.WAITING, waitingon } : { bucket: GTD_TAG.NEXT };
}

// The stage that completes a flow task — the one done() closes a flow task at.
const getClosingStage = ({ stages }) => stages.at(-1);

/**
 * Whether a flow task is stuck on someone its stage does not expect. Blocked is
 * a marker over a stage, not a stage of its own: the task is waiting, and on
 * someone other than the blocker the store files that stage under (`filing`,
 * from parseFlowConfig). A stage with no default blocker (one filed in next) is
 * blocked by any blocker; a closed task, or one at a stage the store no longer
 * declares, is blocked by nothing.
 */
export function isFlowBlocked(task, filing) {
  const stage = filing[task.flowstage];
  if (!stage || task.status !== STATUS.PENDING) return false;
  if (!(task.tags || []).includes(GTD_TAG.WAITING) || !task.waitingon) return false;
  return task.waitingon !== stage.waitingon;
}

// A blocker that would mark a task blocked at `stage`: someone, and not the
// one the store already files the stage under (isFlowBlocked's test).
function assertFlowBlocker(blocker, stage, filing) {
  if (!blocker) throw invalidBlocker('`on` must name who the task is blocked on');
  const expected = filing[stage]?.waitingon;
  if (blocker === expected) {
    throw invalidBlocker(`a ${stage} task already waits on "${expected}" — name someone else, or use unblock_flow_task`);
  }
}

// A flow task as flowTasks() answers it: projected like any list row, with the
// blocked marker read off the full task so a projection cannot drop its inputs.
function shapeFlowTask(task, fields, filing) {
  return { ...shapeRows([task], fields)[0], blocked: isFlowBlocked(task, filing) };
}

function shapeProgressEntry(task) {
  return { uuid: task.uuid, description: task.description };
}

// Everything after this is free text, never Taskwarrior syntax. Required wherever
// we pass user text (a description, an annotation): Taskwarrior lexes an argument
// shaped `project:x` as an attribute even when it is the ENTIRE argument and the
// caller clearly meant text — it applies the attribute and drops the word. Passing
// one argv element via execFile is not enough to prevent it; only this is. It must
// come AFTER any real attribute arguments, since they need parsing.
const END_OF_OPTIONS = '--';

// rc flags every invocation needs (no shell, no confirmation prompts).
const RC_CONFIRMATION_OFF = 'rc.confirmation=off';
// Modifying a task in a recurring series triggers a SECOND question that
// `rc.confirmation=off` does not cover — "modify all pending recurrences of this
// same task?" — and an unanswered prompt blocks the CLI on stdin forever (the
// request never returns, and the wedged child holds the store lock). `no` answers
// it non-interactively and scopes the write to the instance addressed, which is
// what every caller here means: a uuid names one task, not a series.
const RC_RECURRENCE_THIS_INSTANCE_ONLY = 'rc.recurrence.confirmation=no';
// `export` without this emits newline-delimited objects, not a JSON array.
const RC_JSON_ARRAY_ON = 'rc.json.array=on';
// Ignore the active Taskwarrior context, so a read is deterministic regardless
// of what `task context` the store has set.
const RC_CONTEXT_NONE = 'rc.context=none';
// Taskwarrior wakes a task whose `wait` has elapsed by rewriting it back to
// pending — as a side effect of ANY command, including a read. Off, so a
// tickler read can't un-wait the rows it is reporting mid-export.
const RC_GC_OFF = 'rc.gc=off';
// A filtered modify touching more than three tasks asks "proceed?" once more,
// which `rc.confirmation=off` does not answer. Zero lifts the bulk threshold.
const RC_BULK_OFF = 'rc.bulk=0';

// Taskwarrior evaluates the FIRST element of a `tags:` value as a DOM expression
// and stores the result; every later element is literal. So a leading tag whose
// identifier is a column name is substituted — `tags:energy` stores the UDA's
// default "medium", `tags:flowstage` stores nothing, `tags:flowstage-x` stores
// "-x" (the reference is empty, the rest is kept) — while `next,flowstage-x` is
// stored intact. Positional `+tag` is no escape: a hyphenated one is lexed as
// text (see #resolveTags). So the value is rendered with a literal tag first,
// and when every tag is column-led, with this sentinel first, removed by a
// second write. Which identifiers are columns comes from `task _columns`.
const TAGS_LEAD_SENTINEL = 'gtdlead';
const LEADING_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*/;

// A `project:` value is evaluated the same way, and no spelling of the argument
// escapes it (quotes, `rc.dom=off` and `--` all leave it evaluated): led by a
// column name, `project:project-x` stores "-x", `project:status-x` "pending-x",
// and `project:entry-x` fails "Cannot subtract strings". Such a value is written
// through `task import`, which stores the JSON it is given verbatim.

/**
 * Thin wrapper around the Taskwarrior CLI. Constructed once in the
 * composition root and injected into every tool. No tool reads
 * process.env or shells out on its own.
 */
export class TaskService {
  #columnsPromise;
  // The tail of the move() chain; see move() for why moves run one at a time.
  #moveQueue = Promise.resolve();
  // An injected taskrc wins (the test harness and the e2e server pass a
  // disposable store); otherwise the configured store answers — never the
  // checkout's position on disk. See config.mjs.
  constructor({ taskBin, taskrc, glabBin } = {}) {
    const configured = taskBin && taskrc ? { taskBin, taskrc } : resolveStore(process.env);
    this.taskBin = taskBin || configured.taskBin;
    this.taskrc = taskrc || configured.taskrc;
    this.mrApprovals = new MrApprovals({ glabBin });
  }

  // execFile (no shell) — args are passed as an array, so no injection risk.
  async #run(args, input) {
    const pending = execFileAsync(
      this.taskBin,
      [`rc:${this.taskrc}`, RC_CONFIRMATION_OFF, RC_RECURRENCE_THIS_INSTANCE_ONLY, ...args],
      { encoding: 'utf8' },
    );
    pending.child.stdin.end(input);
    const { stdout } = await pending;
    return stdout;
  }

  async export(filter = []) {
    const out = await this.#run([RC_JSON_ARRAY_ON, ...hideArchived(filter), 'export']);
    return JSON.parse(out || '[]');
  }

  /**
   * The Taskwarrior version behind this service — and, by running it at all, the
   * proof that the binary we require is actually there.
   *
   * Deliberately does NOT go through #run: that adds `rc:` flags which make the
   * probe depend on a readable taskrc, and the question here is only "does the
   * binary exist and execute". A missing binary surfaces as spawn ENOENT, which
   * names nothing useful, so it is re-thrown with code TASKWARRIOR_MISSING for
   * callers to turn into install guidance.
   */
  async version() {
    try {
      const { stdout } = await execFileAsync(this.taskBin, ['--version'], { encoding: 'utf8' });
      return stdout.trim();
    } catch (err) {
      const missing = new Error(`Taskwarrior not found at "${this.taskBin}".`, { cause: err });
      missing.code = ERR_TASKWARRIOR_MISSING;
      missing.taskBin = this.taskBin;
      throw missing;
    }
  }

  /**
   * The state of the .taskrc contract in THIS store — its version, which source
   * configured it, and any contract key the store is missing.
   *
   * Read from two places because neither alone is enough: `_show` gives the
   * effective configuration (what actually decides whether a modify errors or an
   * urgency ranks, including anything `include`d), while the marker and version
   * are comments only the raw taskrc carries.
   *
   * A missing taskrc is not an error here — it is the answer (`source: none`),
   * and it is what setup runs this to find out.
   */
  async contractStatus() {
    const [show, baseline, taskrc] = await Promise.all([
      this.#run(['_show']),
      this.#showVanilla(),
      readFile(this.taskrc, 'utf8').catch(() => ''),
    ]);
    return contractStatus({ show, baseline, taskrc });
  }

  /**
   * Move every task still at a renamed UDA value to its new name — the stored
   * half of a breaking contract change (VALUE_RENAMES). Every status, completed
   * and deleted included, so no history keeps a value the store now rejects.
   * Idempotent: once nothing matches `from`, it writes nothing.
   *
   * The write widens the UDA's allowed values for the one call
   * (`rc.uda.<uda>.values=`), so it works whichever side of the taskrc upgrade
   * the store is on: before it the new value is not yet allowed, after it the
   * old one no longer is.
   *
   * @returns {Promise<Array<{uda: string, from: string, to: string, migrated: number}>>}
   */
  async migrateValueRenames() {
    const results = [];
    for (const rename of VALUE_RENAMES) {
      results.push({ ...rename, migrated: await this.#migrateValueRename(rename) });
    }
    return results;
  }

  async #migrateValueRename({ uda, from, to }) {
    const allowed = await this.#loadAllowedValues(uda);
    // A store whose own list dropped the new name has nothing to move tasks to.
    if (!allowed.includes(to)) return 0;
    const widened = `rc.${buildUdaValuesKey(uda)}=${[...allowed, from].join(',')}`;
    const filter = [RC_CONTEXT_NONE, widened, `${uda}.is:${from}`];
    const count = Number((await this.#run([...filter, 'count'])).trim()) || 0;
    if (count > 0) await this.#run([RC_BULK_OFF, ...filter, 'modify', `${uda}:${to}`]);
    return count;
  }

  // The values a UDA is held to in THIS store — the effective list, so a user's
  // own override is what a migration widens, not the contract's default.
  async #loadAllowedValues(uda) {
    const settings = parseShowSettings(await this.#run(['_show']));
    return parseValueList(settings.get(buildUdaValuesKey(uda)));
  }

  /**
   * The store's coding-work flow (parseFlowConfig). Read on every call, so an
   * edit to the taskrc takes effect without a restart; both transports answer
   * with it, so no client keeps a copy of its own.
   */
  async flowConfig() {
    return parseFlowConfig(await this.#run(['_show']));
  }

  // Taskwarrior's built-in defaults, read through an empty rc (`rc:/dev/null`) so
  // nothing of this store leaks in. contractStatus() diffs against it to tell a
  // store's own contract config apart from what Taskwarrior ships — otherwise a
  // fresh store, which already reports the `next` boost and priority
  // coefficients, reads as `external` instead of `none`.
  async #showVanilla() {
    const { stdout } = await execFileAsync(
      this.taskBin,
      ['rc:/dev/null', RC_CONFIRMATION_OFF, '_show'],
      { encoding: 'utf8' },
    );
    return stdout;
  }

  /**
   * List tasks, filtered and shaped for a caller that must not dump the whole
   * store. On top of the Taskwarrior-side filters (`status`/`project`/`tag`):
   *   - `search`  — case-insensitive substring, or an array of them; keeps a
   *                 task whose description OR any annotation matches any term.
   *                 Applied in-process (TW's own `/regex/` search is
   *                 column-config-dependent and not what we want here).
   *   - `active`  — only started tasks, whatever bucket they sit in.
   *   - `completedAfter` / `completedBefore` — a completion window, each bound
   *                 exclusive (Taskwarrior's `end.after` / `end.before`). Needs
   *                 `status: completed`.
   *   - `offset`  — skip this many after sorting, so a capped list can page
   *                 instead of silently dropping everything past `limit`.
   *   - `limit`   — max returned. Ranking is a STABLE urgency-desc sort with a
   *                 uuid tiebreak, so `limit`+`offset` slice a deterministic
   *                 order (TW export order is not guaranteed stable).
   *   - `fields`  — array of key names to project each task down to (compact
   *                 output). Unknown keys are dropped; `uuid` is always kept so
   *                 a compact row is still actionable.
   *   - `gtdparent` — children of this parent (uuid or leading prefix). Input
   *                 that is not uuid-shaped matches nothing, as in get(), so it
   *                 can't be lexed as an arbitrary filter.
   */
  async list({
    status = STATUS.PENDING, project, tag, search, gtdparent, active, completedAfter, completedBefore,
    offset = 0, limit, fields,
  } = {}) {
    const filter = [RC_CONTEXT_NONE, ...buildCompletionWindowFilter({ status, completedAfter, completedBefore })];
    if (status && status !== STATUS.ALL) filter.push(`status:${status}`);
    if (project) filter.push(`project:${project}`);
    if (tag === GTD_TAG.ARCHIVED) filter.push(PLUS_ARCHIVED);
    if (gtdparent !== undefined) {
      const parent = gtdparentFilter(gtdparent);
      if (!parent) return [];
      filter.push(parent);
    }
    let tasks = await this.export(filter);

    // Applied here, not as a `+tag` filter: the CLI lexes that as an expression,
    // so a tag like `flowstage-breadcrumb-001` fails with "Cannot subtract from
    // a Boolean value", and `tags.word:` splits on hyphens so it is not exact.
    if (tag) tasks = tasks.filter((t) => (t.tags || []).includes(tag));

    if (active) tasks = tasks.filter((t) => t.start);

    if (search) {
      const needles = toNeedles(search);
      tasks = tasks.filter((t) => matchesAnyTerm(t, needles));
    }

    // Stable rank: urgency desc, uuid asc as the tiebreak. Without this the
    // slice below would page over TW's unspecified export order.
    tasks.sort((a, b) => (b.urgency || 0) - (a.urgency || 0) || a.uuid.localeCompare(b.uuid));

    const start = Number.isInteger(offset) && offset > 0 ? offset : 0;
    tasks = limit ? tasks.slice(start, start + limit) : tasks.slice(start);

    tasks = shapeRows(tasks, fields);
    return tasks;
  }

  /**
   * Fetch tasks by uuid — the lookup `list` can't serve (it filters by
   * status/project/tag/search only). `uuid` is a full uuid or a leading prefix
   * (Taskwarrior matches the start of the uuid); a prefix may match more than
   * one, so this always answers with an array. `rc.context=none` so an exact-id
   * fetch is never hidden by an active Taskwarrior context. Input that is not
   * uuid-shaped matches nothing rather than being lexed as a filter. `fields`
   * projects each hit down as in `list`.
   */
  async get(uuid, { fields } = {}) {
    const id = String(uuid ?? '').trim();
    if (!UUID_PREFIX.test(id)) return [];
    const tasks = await this.export([RC_CONTEXT_NONE, id]);
    return shapeRows(tasks, fields);
  }

  /**
   * The GTD inbox: pending tasks awaiting clarification. A task is inbox when it
   * carries no GTD-state tag — bare OR carrying only topic tags (classifyState's
   * fallthrough) — and is not a still-asleep tickler. This is the single reading
   * behind the list_inbox tool, the REST /tasks/inbox route, and the dashboard
   * inbox bucket. `rc.context=none` keeps it deterministic under an active TW
   * context, matching the REST read path.
   */
  async inbox({ nowMs = Date.now(), fields } = {}) {
    const pending = await this.export([RC_CONTEXT_NONE, `status:${STATUS.PENDING}`]);
    const rows = pending.filter(
      (tw) => classifyState(tw) === STATE.INBOX && !isDeferredFutureTw(tw, nowMs),
    );
    return shapeRows(rows, fields);
  }

  /**
   * The reference cards: pending tasks carrying the reference tag, each one a
   * project's links, paths and resume commands rather than work. The reading
   * behind the list_reference tool and the REST /tasks/reference route, with
   * inbox()'s `rc.context=none` for the same determinism.
   */
  async reference({ fields } = {}) {
    const pending = await this.export([RC_CONTEXT_NONE, `status:${STATUS.PENDING}`]);
    return shapeRows(pending.filter((tw) => classifyState(tw) === STATE.REFERENCE), fields);
  }

  /**
   * A card's chain: every task whose `gtdparent` is the card, in `[n/N]` order
   * (chain.mjs), with how many of them are done. Completed children stay on it
   * — they are the progress — and deleted ones are dropped work, so they leave
   * both the list and the total.
   *
   * The card is resolved first, through get()'s uuid validation, so a prefix
   * addresses it like any other verb and an unknown one is a not-found rather
   * than an empty chain. Children are then matched on the card's FULL uuid:
   * `gtdparent` holds full uuids, and the caller's prefix may be shorter.
   *
   * `fields` projects the card and each child as in list().
   */
  async children(cardUuid, { fields } = {}) {
    const [card] = await this.get(cardUuid);
    if (!card) throw taskNotFound(cardUuid);
    // Three statuses, because a child asleep in the tickler is Taskwarrior
    // `waiting` (out of the pending export) yet still a step of the chain.
    const [pending, waiting, completed] = await Promise.all([
      this.#childrenWithStatus(card.uuid, STATUS.PENDING),
      this.#childrenWithStatus(card.uuid, STATUS.WAITING),
      this.#childrenWithStatus(card.uuid, STATUS.COMPLETED),
    ]);
    const chain = [...pending, ...waiting, ...completed].sort(byChainOrder);
    const shape = (task) => (fields && fields.length ? projectFields(task, fields) : task);
    return {
      card: shape(card),
      children: chain.map(shape),
      progress: { done: completed.length, total: chain.length },
    };
  }

  // `rc.context=none` for the same determinism as inbox(); `rc.gc=off` so the
  // read of a waiting child cannot wake it mid-export (see tickler()).
  #childrenWithStatus(parentUuid, status) {
    return this.export([RC_GC_OFF, RC_CONTEXT_NONE, `status:${status}`, `gtdparent:${parentUuid}`]);
  }

  /**
   * The coding-work flow as a board: every task carrying a flow stage, grouped
   * one entry per stage in the store's order (flowConfig) — empty stages included, so a
   * reader draws the whole pipeline — or only `stage` when one is named. The
   * stage, not the bucket, decides the group, so a ticket shows wherever its
   * bucket has put it.
   *
   * Read across the same statuses as children(): a ticket asleep in the
   * tickler is still in the pipeline, and a merged one completed into it.
   * Deleted tickets are dropped work and leave the board. Within a stage the
   * order is the chain's (byChainOrder), and each task carries `blocked`
   * (isFlowBlocked) so no reader re-derives the marker.
   *
   * `gtdparent` narrows to one card's tickets and, like list()'s, matches
   * nothing when it is not uuid-shaped; `fields` projects each task as in
   * list(), `blocked` always kept.
   */
  async flowTasks({ gtdparent, project, stage, fields } = {}) {
    const { stages: all, filing } = await this.flowConfig();
    if (stage !== undefined && !all.includes(stage)) throw invalidStage(all);
    const stages = stage === undefined ? all : [stage];
    const tasks = await this.#flowExport({ gtdparent, project });
    return {
      stages: stages.map((s) => ({
        stage: s,
        tasks: tasks.filter((t) => t.flowstage === s).sort(byChainOrder)
          .map((t) => shapeFlowTask(t, fields, filing)),
      })),
    };
  }

  /**
   * How far one project's work has moved through the flow: its tasks grouped
   * by stage, in the store's order, plus `unstaged` — the open tasks carrying
   * no stage yet. `total` counts both. A reference card is not work, and a task
   * completed without a stage was done outside the flow; neither counts.
   * `project` matches subprojects, as on the board.
   */
  async flowProgress({ project }) {
    const [{ stages }, unstaged] = await Promise.all([
      this.flowTasks({ project }),
      this.#loadOpenUnstaged(project),
    ]);
    const grouped = await this.#shapeStagedProgress(stages);
    return {
      project,
      total: unstaged.length + grouped.reduce((n, s) => n + s.tasks.length, 0),
      stages: grouped,
      unstaged: unstaged.map(shapeProgressEntry),
    };
  }

  #shapeStagedProgress(stages) {
    return Promise.all(stages.map(async ({ stage, tasks }) => ({
      stage,
      tasks: await Promise.all(tasks.map((t) => this.#shapeStagedProgressEntry(t))),
    })));
  }

  // A staged ticket carries its MR when one is annotated, and, while the
  // ticket is open, the approvals GitLab still wants on it.
  async #shapeStagedProgressEntry(task) {
    const entry = shapeProgressEntry(task);
    const url = findLatestMrUrl(task);
    if (!url) return entry;
    const approvals = task.status === STATUS.COMPLETED ? null : await this.mrApprovals.loadApprovals(url);
    return { ...entry, mr: { url, ...approvals } };
  }

  // A tickler-asleep task is still open work, hence status:waiting too.
  async #loadOpenUnstaged(project) {
    const filter = [RC_GC_OFF, RC_CONTEXT_NONE, `project:${project}`, 'flowstage:', `-${GTD_TAG.REFERENCE}`];
    const byStatus = await Promise.all([STATUS.PENDING, STATUS.WAITING].map((status) =>
      this.export([...filter, `status:${status}`])));
    return byStatus.flat().sort(byChainOrder);
  }

  // Every staged task under the filters, across FLOW_READ_STATUSES. `rc.gc=off`
  // so reading a waiting ticket cannot wake it mid-export (see tickler()).
  async #flowExport({ gtdparent, project }) {
    const filter = ['flowstage.any:'];
    if (project) filter.push(`project:${project}`);
    if (gtdparent !== undefined) {
      const parent = gtdparentFilter(gtdparent);
      if (!parent) return [];
      filter.push(parent);
    }
    const byStatus = await Promise.all(FLOW_READ_STATUSES.map((status) =>
      this.export([RC_GC_OFF, RC_CONTEXT_NONE, `status:${status}`, ...filter])));
    return byStatus.flat();
  }

  /**
   * The tickler: every task still asleep, whichever way it was put to sleep.
   *
   * A task defers two ways, and they land in different Taskwarrior statuses:
   *   - a future `wait` flips the row to status:waiting, so it leaves the
   *     pending export entirely (what tickle/addTickler write);
   *   - a `+tick` task dated by `due` alone — set by hand, or by a plugin
   *     report — stays status:pending, and the date is the only thing marking
   *     it asleep.
   * Reading only the waiting export therefore missed the second kind: held out
   * of every dashboard bucket as future-deferred, yet absent from the one view
   * meant to hold it, so it appeared nowhere at all. Hence the union, and hence
   * this living on the service — the dashboard partition, the REST route and
   * the list_tickler tool all read the set from here rather than each spelling
   * out a filter that can drift.
   *
   * `deferUntilTw` (gtd-state) owns which date counts; `isDeferredFutureTw`
   * owns whether it has arrived — the same pair the buckets hide a tickler by,
   * so the two readings cannot disagree about what is asleep.
   */
  async tickler({ nowMs = Date.now(), fields } = {}) {
    const [waiting, pending] = await Promise.all([
      this.export([RC_GC_OFF, RC_CONTEXT_NONE, `status:${STATUS.WAITING}`]),
      this.export([RC_CONTEXT_NONE, `status:${STATUS.PENDING}`]),
    ]);
    // Disjoint by status, so this concatenation cannot double-count a row.
    const rows = [...waiting, ...pending.filter((tw) => isDeferredFutureTw(tw, nowMs))];
    return shapeRows(rows, fields);
  }

  /**
   * The description-is-a-title soft check (title.mjs): returns `payload` with a
   * `warnings` array attached when `description` is over the limit, unchanged
   * otherwise. Exposed on the service so both transports decorate their
   * responses from the one rule.
   */
  titleAdvisory(payload, description) {
    return withTitleWarnings(payload, description);
  }

  async add(description, { project, tags = [], priority, due } = {}) {
    const imported = await this.#findProjectToImport(project);
    const args = ['add'];
    if (project && !imported) args.push(`project:${project}`);
    // Tags via the `tags:` attribute (comma list), NOT positional `+tag` args.
    // A hyphenated `+gc-refine` is parsed as replacement description text here,
    // clobbering the description and dropping the tag (same quirk as modify()).
    const rendered = tags.length ? await this.#renderTags(tags) : null;
    if (rendered) args.push(rendered.arg);
    if (priority) args.push(`priority:${priority}`);
    if (due) args.push(`due:${due}`);
    // Attributes first, then the description as free text — a description of
    // "project:x" must stay a description rather than set the project.
    args.push(END_OF_OPTIONS, description);
    const out = await this.#run(args);
    const m = /Created task (\d+)/.exec(out);
    if (m) {
      const [created] = await this.export([m[1]]);
      if (created) return this.#applyFollowUpWrites(created.uuid, { rendered, imported }, created);
    }
    return { message: out.trim() };
  }

  async #findProjectToImport(project) {
    return project && (await this.#isColumnLed(project)) ? project : undefined;
  }

  // Whether Taskwarrior would evaluate `value` as an expression rather than
  // store it: its leading identifier is a column name.
  async #isColumnLed(value) {
    const columns = await this.#columns();
    return columns.has(LEADING_IDENTIFIER.exec(value.trim())?.[0]);
  }

  // The store's column names — built-ins and UDAs — read once per instance.
  #columns() {
    this.#columnsPromise ??= this.#run(['_columns']).then(
      (out) => new Set(out.split('\n').map((s) => s.trim()).filter(Boolean)),
    );
    return this.#columnsPromise;
  }

  /**
   * The `tags:` argument for a desired set, led by a tag the lexer stores
   * literally (see TAGS_LEAD_SENTINEL). `sentinel` says the value had to be led
   * by the sentinel, which the caller removes with #dropTagsLead after the
   * write. An empty set renders `tags:` — a clear, with nothing to evaluate.
   */
  async #renderTags(tags) {
    const list = [...tags];
    if (list.length === 0) return { arg: 'tags:', sentinel: false };
    const columnLed = await Promise.all(list.map((t) => this.#isColumnLed(t)));
    const literal = columnLed.indexOf(false);
    if (literal < 0) return { arg: `tags:${[TAGS_LEAD_SENTINEL, ...list].join(',')}`, sentinel: true };
    const lead = list.splice(literal, 1);
    return { arg: `tags:${[...lead, ...list].join(',')}`, sentinel: false };
  }

  // The writes the main command could not carry: the sentinel's removal and an
  // evaluated project.
  async #applyFollowUpWrites(uuid, { rendered, imported }, stored) {
    let task = stored;
    if (rendered?.sentinel) task = await this.#dropTagsLead(uuid);
    if (imported) task = await this.#importProject(uuid, imported);
    return task;
  }

  #dropTagsLead(uuid) {
    return this.#command(uuid, 'modify', [`-${TAGS_LEAD_SENTINEL}`]);
  }

  // Sets `project` without the lexer (see the note under TAGS_LEAD_SENTINEL).
  async #importProject(uuid, project) {
    const current = await this.#readTask(uuid);
    if (!current) throw taskNotFound(uuid);
    await this.#run(['import', '-'], JSON.stringify([{ ...current, project }]));
    return this.#readTask(current.uuid);
  }

  // Every mutation is addressed by uuid, so an unresolvable one is a not-found
  // rather than a Taskwarrior malfunction. Translating it here means both
  // transports get the right answer without either parsing stderr, and the raw
  // failure — which embeds the whole argv including the taskrc path — never
  // reaches a response body.
  async #command(uuid, command, extra = []) {
    try {
      await this.#run([uuid, command, ...extra]);
    } catch (err) {
      await this.#assertCommandLanded(uuid, command, err);
    }
    return this.#readTask(uuid);
  }

  /**
   * Whether a non-zero `task` exit actually means the write didn't happen —
   * because often it doesn't. Taskwarrior refuses per task and still commits the
   * rest, so the exit code is a verdict on the whole filter, not on this uuid.
   * The store is the only thing that knows, so ask it.
   *
   * That makes these verbs idempotent, which is the honest reading: a task that
   * is already completed IS completed, and reporting failure only sent callers
   * into a retry that returned a second, different-looking error for the same
   * settled state.
   *
   * The two genuine failures keep their own answers: an unresolvable uuid (the
   * one refusal Taskwarrior does put on stderr) stays a not-found, and a task
   * that resolved but never reached the asked-for state is refused with
   * Taskwarrior's own reason.
   */
  async #assertCommandLanded(uuid, command, err) {
    if (String(err?.stderr || '').includes(TW_NO_MATCH)) throw taskNotFound(uuid);
    const reached = COMMAND_GOAL[command];
    if (reached && reached(await this.#readTask(uuid))) return;
    throw commandRefused(command, err);
  }

  // Every mutation answers with the stored task, so callers see what actually
  // landed rather than what they asked for.
  async #readTask(uuid) {
    const [task] = await this.export([uuid]);
    return task ?? null;
  }

  /**
   * `task <uuid> done`. Completing a flow task means it merged: the closing
   * stage is stamped first, through the same write setFlowStage() uses, so the
   * closed ticket cannot sit at the stage it was worked in. Deleted work is
   * left to `done` to refuse, unstamped. A task off the flow completes as is,
   * tags and all, so a reopen returns it to the bucket it came from.
   *
   * Resolved through get(), so input that is not uuid-shaped is never read as
   * a filter that could stamp some other task; it falls through to `done`,
   * which answers it as before.
   */
  async done(uuid) {
    const [task] = await this.get(uuid);
    const config = task?.flowstage ? await this.flowConfig() : null;
    // A store that declares no stages has no closing stage to stamp.
    return config?.stages.length ? this.#merge(task, config) : this.#command(uuid, 'done');
  }

  // Close a task at the closing stage. A completed one is stamped and left
  // completed (`done` is idempotent), its end date untouched.
  async #merge(task, config) {
    if (task.status !== STATUS.DELETED) await this.#stampStage(task.uuid, getClosingStage(config), config.filing);
    return this.#command(task.uuid, 'done');
  }

  // Write a flow stage together with the bucket move its filing gives it — the
  // one write behind setFlowStage() and a flow task's done().
  #stampStage(uuid, stage, filing) {
    return this.#modify(uuid, { ...stageMoveSpec(filing[stage]), [STAGE_ATTR]: stage });
  }

  /**
   * `task <uuid> start` — after taking the task out of whatever parked it.
   *
   * A started task is "In Progress", and that is its entire state: the same rule
   * #assertNotParkingStarted enforces from the other direction, where parking a
   * started task is refused. Starting a parked one was the hole left in it —
   * `task start` touches only the timer, so a `waiting` task came back started
   * AND waiting, in two states at once with a blocker the UI still rendered.
   *
   * It is resolved by clearing the parking rather than refusing the start,
   * because starting a task is the strongest statement there is that it isn't
   * parked: the task is promoted to `next` (dropping the bucket tag, and with it
   * `waitingon` and any defer date, via modify's own invariants) and then
   * started. An unparked task takes no extra write.
   */
  async start(uuid) {
    await this.#unparkForStart(uuid);
    return this.#command(uuid, 'start');
  }

  // A task that doesn't resolve is left to `start` to refuse, so the failure
  // stays the one the caller expects (a not-found) rather than a modify error.
  async #unparkForStart(uuid) {
    const current = await this.#readTask(uuid);
    if (!current || !isParked(current, Date.now())) return;
    await this.modify(uuid, bucketMoveSpec(GTD_TAG.NEXT));
  }

  stop(uuid) {
    return this.#command(uuid, 'stop');
  }

  /**
   * Bring a completed or dropped task back to pending. Clearing `end` matters:
   * a pending task still carrying one reads as closed work.
   *
   * With no `bucket` the task keeps the tags it closed with, so it returns to
   * the bucket it came from. A `bucket` re-files it via bucketMoveSpec. Every
   * refusal is decided before the first write, so a bad request leaves the
   * task closed instead of reopened with the requested move skipped.
   *
   * A task that is already open is left alone and returned — the same
   * idempotent reading done() has.
   */
  async reopen(uuid, { bucket, waitingOn } = {}) {
    const current = await this.#readTask(uuid);
    if (!current) throw taskNotFound(uuid);
    const move = this.#reopenMove(bucket, waitingOn);
    if (CLOSED_STATUSES.has(current.status)) await this.#command(uuid, 'modify', REOPEN_ARGS);
    return move ? this.modify(uuid, move) : this.#readTask(uuid);
  }

  #reopenMove(bucket, waitingOn) {
    if (bucket === undefined) return null;
    return checkedBucketMove('reopen', REOPEN_BUCKETS, bucket, waitingOn);
  }

  annotate(uuid, note) {
    return this.#command(uuid, 'annotate', [END_OF_OPTIONS, note]);
  }

  /**
   * `task <uuid> denotate <text>` — remove ONE annotation, identified by its full
   * text. The bare CLI command is an unsafe primitive to forward: it matches a
   * SUBSTRING and removes the first annotation containing it, and it exits 0 when
   * nothing matches at all. So resolve the target here and refuse the two cases
   * the CLI would get wrong:
   *   - nothing matches `note` exactly → throw, never a silent no-op;
   *   - an earlier annotation merely CONTAINS `note`, so the CLI would delete
   *     that one instead → throw rather than remove the wrong note.
   */
  async denotate(uuid, note) {
    const task = await this.#readTask(uuid);
    const descriptions = (task?.annotations || []).map((a) => a.description);
    this.#assertRemovableAnnotation(uuid, descriptions, note);
    return this.#command(uuid, 'denotate', [END_OF_OPTIONS, note]);
  }

  // Rejections carry ERR_ANNOTATION_UNRESOLVED so a transport can tell "the
  // caller named the wrong annotation" (a 400) from a genuine CLI failure (a 500)
  // without matching on message text.
  #assertRemovableAnnotation(uuid, descriptions, note) {
    if (!descriptions.includes(note)) {
      throw annotationUnresolved(
        `no annotation on ${uuid} exactly matches ${JSON.stringify(note)}`
        + ` (matching is on the full text, not a substring).`,
      );
    }
    const cliWouldRemove = descriptions.find((d) => d.includes(note));
    if (cliWouldRemove !== note) {
      throw annotationUnresolved(
        `an earlier annotation ${JSON.stringify(cliWouldRemove)} contains ${JSON.stringify(note)},`
        + ` so Taskwarrior would remove that one instead. Pass the full text of the annotation`
        + ` you mean.`,
      );
    }
  }

  /**
   * Swap one annotation's text. Taskwarrior has no in-place annotation edit, so
   * this is a denotate + annotate: the replacement gets a NEW entry timestamp and
   * moves to the end of the list. Removal is validated first, so a `note` that
   * doesn't match leaves the task untouched.
   */
  async replaceAnnotation(uuid, note, replacement) {
    await this.denotate(uuid, note);
    return this.annotate(uuid, replacement);
  }

  // ---- GTD workflow verbs (capture → clarify → engage) --------------------

  /**
   * GTD capture — the inbox front door. A new task tagged `+in` with no project
   * and no other decisions; clarify() sorts it into a bucket later. Deliberately
   * takes only the description so a spontaneous capture stays decision-free.
   */
  capture(description) {
    return this.add(description, { tags: [GTD_TAG.IN] });
  }

  /**
   * GTD clarify — sort an inbox (`+in`) task into a bucket. Clears every
   * GTD-state tag (including `tick`) and sets the target bucket tag; optionally
   * assigns a project and, for `waiting`, records who it's blocked on. `bucket`
   * is one of CLARIFY_BUCKETS. A dated tickler defer is tickle()'s job, not
   * a clarify bucket.
   */
  async clarify(uuid, { bucket, project, waitingOn } = {}) {
    if (!CLARIFY_BUCKETS.includes(bucket)) {
      throw new Error(`clarify: bucket must be one of ${CLARIFY_BUCKETS.join(', ')}`);
    }
    const spec = bucketMoveSpec(bucket);
    if (project !== undefined) spec.project = project;
    if (waitingOn !== undefined) spec.waitingon = waitingOn;
    return this.modify(uuid, spec);
  }

  /**
   * GTD tickle — defer a task into the tickler in one call: tag `+tick` and set
   * `wait`+`due` to the date, a future `wait` parking the task out of the
   * pending set until then. `date` is YYYY-MM-DD.
   *
   * The GTD-state tag is deliberately left alone. `+tick` is a deferral marker
   * layered ON TOP of a bucket, not a bucket of its own — the taskrc contract
   * says so and `classifyState` has no `tick` case, so a task stripped down to
   * `[tick]` reads as inbox the moment its date arrives, and clarified work
   * comes back unclarified with nothing recording where it had been filed.
   * Ending the deferral is what bucketMoveSpec is for; deferring is not a move.
   *
   * An optional `bucket` (one of CLARIFY_BUCKETS) re-files the task in the same
   * write — the bucket move, then the defer on top — so parking a `next` task as
   * someday-until-a-date is one call. `waiting` needs `waitingOn`, as in clarify.
   */
  async tickle(uuid, { date, bucket, waitingOn } = {}) {
    if (!ISO_DATE.test(date || '')) throw new Error('tickle: date must be YYYY-MM-DD');
    const move = this.#tickleMove(bucket, waitingOn);
    return this.modify(uuid, {
      ...move,
      wait: date,
      due: date,
      addTags: [...move.addTags, GTD_TAG.TICK],
    });
  }

  // The re-filing half of tickle(): the bucket move minus its `-tick`; its
  // cleared `wait` is overwritten by the defer. No bucket leaves the state tags alone.
  #tickleMove(bucket, waitingOn) {
    if (bucket === undefined) return { addTags: [], removeTags: [] };
    const move = checkedBucketMove('tickle', CLARIFY_BUCKETS, bucket, waitingOn);
    return { ...move, removeTags: move.removeTags.filter((t) => t !== GTD_TAG.TICK) };
  }

  /**
   * Create a NEW task straight into the tickler — the one-call twin of tickle().
   * Captures the description, then defers it to the return date, so the task is
   * born parked (`+tick`, future `wait`) rather than dropping into the inbox for
   * a second clarify step. `date` is YYYY-MM-DD; validated before anything is
   * created, so a bad date leaves no orphan task behind.
   */
  async addTickler(description, { date } = {}) {
    if (!ISO_DATE.test(date || '')) throw new Error('addTickler: date must be YYYY-MM-DD');
    const created = await this.capture(description);
    return this.tickle(created.uuid, { date });
  }

  /**
   * `task <uuid> modify ...` — set/clear attributes and add/remove tags in one
   * call. `spec` may carry `addTags`/`removeTags` (string arrays → `+t`/`-t`)
   * plus any keys in EDIT_ATTRS; a `null`/`''` value clears that field
   * (`key:`). Unknown keys are ignored. Re-exports and returns the task.
   * Existing signatures are untouched, so the standalone MCP and the current
   * write routes keep working.
   *
   * The flow stage is refused, not ignored: it moves only with its bucket, via
   * setFlowStage(), and a silent drop would read as a stage that was written.
   */
  async modify(uuid, spec = {}) {
    assertNoStage(spec);
    return this.#modify(uuid, spec);
  }

  // modify() without the stage guard — the one write path, which setFlowStage()
  // uses to stamp the stage together with its bucket move.
  async #modify(uuid, spec) {
    const { tags, addTags = [], removeTags = [], ...attrs } = spec;
    await this.#assertTickHasDefer(uuid, { tags, addTags, attrs });
    await this.#assertNotParkingStarted(uuid, { tags, addTags, attrs });
    await this.#assertBlockerNamed(uuid, { tags, addTags, attrs });
    const desiredTags = await this.#resolveTags(uuid, { tags, addTags, removeTags });
    await this.#assertBlockerInWaiting(uuid, attrs, desiredTags);
    const withDue = await this.#withTicklerDueInvariant(uuid, attrs);
    const { imported, cliAttrs } = await this.#splitImportedProject(withDue);
    const extra = this.#attrArgs(this.#withBlockerInvariant(cliAttrs, desiredTags));
    const rendered = desiredTags ? await this.#renderTags(desiredTags) : null;
    if (rendered) extra.push(rendered.arg);
    const modified = extra.length ? await this.#command(uuid, 'modify', extra) : null;
    const stored = await this.#applyFollowUpWrites(uuid, { rendered, imported }, modified);
    // `task <uuid> modify` with no mods is an error; an empty spec is a no-op
    // read so callers can PATCH with nothing and still get the task back.
    return stored ?? this.#readTask(uuid);
  }

  /**
   * `waitingon` names who a task is blocked on, which is only meaningful while
   * the task sits in the `waiting` bucket. So a write that takes the `waiting`
   * tag off must clear the field in the same call, or the task keeps a stale
   * blocker that the UI still renders ("waiting on Legal" on a task that is now
   * `next`). Enforced here, on the resolved tag set, so every caller inherits
   * it — clarify/tickle, the /api/v1 PATCH, and modify_task on both transports.
   *
   * One case is deliberately left alone: `desiredTags === null`, meaning the
   * caller asked for no tag change at all, so an unrelated write must not wipe
   * the blocker.
   *
   * This is the IMPLICIT clear — the spec said nothing about the blocker. A
   * spec that names one while the task ends up outside the bucket is refused by
   * #assertBlockerInWaiting before this runs, so the two never meet.
   */
  /**
   * The mirror of #withBlockerInvariant: that one clears `waitingon` when the
   * `waiting` tag comes off, this one refuses to put the tag ON without a
   * blocker. Together they keep the tag and the field inseparable, so no task can
   * render "Waiting on: not specified".
   *
   * Fires only when a write *asks* for the tag — via `addTags` or a replacement
   * `tags` set — not whenever a waiting task is touched. That distinction matters
   * for two reasons: a task already in the bucket carries its blocker already, and
   * tasks that reached the bad state before this rule existed must stay editable,
   * including editable enough to repair.
   */
  /**
   * A started task is "In Progress", and that is its entire state — it must not
   * also read as someday, or sit deferred where no list shows it. So a write that
   * parks a started task is refused until it is stopped.
   *
   * Parking means one of PARKING_TAGS, or a future-dated `wait`. `next` is not
   * parking (it is where a started task belongs), and neither are done/drop or any
   * non-bucket edit — those reach the CLI by other paths or leave the tag set
   * alone, so they never trip this.
   *
   * The legacy dashboard routes had this guard; the PATCH and the GTD verbs did
   * not. Living here, all of them get it.
   */
  async #assertNotParkingStarted(uuid, { tags, addTags, attrs }) {
    const requested = [...addTags, ...(Array.isArray(tags) ? tags : [])];
    const parkingTag = Object.keys(PARKING_LABELS).find((t) => requested.includes(t));
    const parking = parkingTag ? PARKING_LABELS[parkingTag] : attrs.wait ? 'the tickler' : null;
    if (!parking) return;
    const current = await this.#readTask(uuid);
    if (current?.start) throw taskStarted(parking);
  }

  async #assertBlockerNamed(uuid, { tags, addTags, attrs }) {
    const asksForWaiting =
      addTags.includes(GTD_TAG.WAITING) || (Array.isArray(tags) && tags.includes(GTD_TAG.WAITING));
    if (!asksForWaiting) return;
    if (attrs.waitingon) return;
    const current = await this.#readTask(uuid);
    if (!current?.waitingon) throw waitingNeedsBlocker();
  }

  /**
   * `tick` is the tickler tag — a deferred task, parked until a return date. It
   * is well-formed only paired with a `wait`, so the only writes allowed to add
   * it are the ones that also set the date: tickle()/addTickler() and the REST
   * PATCH deferUntil (buildModifySpec). A bare tag edit that adds `tick` would
   * leave a task tagged deferred with nothing to wake it — off every list — so
   * it is refused here, pointing the caller at the tickler verbs.
   *
   * Like the other guards, it fires only when a write ASKS to add the tag (via
   * `addTags` or a replacement `tags` set), never when a deferred task is merely
   * carried along or the tag is being removed.
   *
   * "Adds tick" and "keeps the tick it already has" are different writes, and
   * the spec alone cannot tell them apart — a replacement `tags` set naming
   * `tick` looks identical either way. So the task's current tags decide:
   * retaining a tick introduces no dateless tick, because the `wait` that made
   * it well-formed is already on the task and this write does not touch it.
   * Reading only the spec refused the repair for a task whose bucket tag had
   * been dropped, leaving `addTags` as the one way back in.
   *
   * A task that reached the dateless state before any of this existed is left
   * repairable for the same reason: fixing its bucket doesn't ask for the tick
   * it is already wearing.
   */
  async #assertTickHasDefer(uuid, { tags, addTags, attrs }) {
    const requested = [...addTags, ...(Array.isArray(tags) ? tags : [])];
    if (!requested.includes(GTD_TAG.TICK)) return;
    if (attrs.wait) return;
    const current = await this.#readTask(uuid);
    if ((current?.tags || []).includes(GTD_TAG.TICK)) return;
    throw tickNeedsDefer();
  }

  /**
   * `tickle` parks a task by setting `wait` AND `due` to the same return date,
   * so when a caller clears the defer the mirrored `due` is left behind as an
   * orphan deadline the lists then render.
   *
   * `due` is a genuine deadline field, though — clearing it on every defer-clear
   * would destroy real deadlines. So it is dropped only when it still mirrors
   * `wait`, which is tickle's own signature. A deferred task that carries a real
   * deadline keeps it.
   *
   * Only reads the task on the narrow path that needs it: a spec clearing `wait`
   * without saying anything about `due`.
   */
  async #withTicklerDueInvariant(uuid, attrs) {
    if (attrs.wait !== null || 'due' in attrs) return attrs;
    const current = await this.#readTask(uuid);
    if (!current?.due || !current?.wait || current.due !== current.wait) return attrs;
    return { ...attrs, due: null };
  }

  async #splitImportedProject(attrs) {
    const imported = await this.#findProjectToImport(attrs.project);
    if (!imported) return { imported, cliAttrs: attrs };
    const { project, ...rest } = attrs;
    return { imported, cliAttrs: rest };
  }

  #withBlockerInvariant(attrs, desiredTags) {
    if (desiredTags === null) return attrs;
    if (desiredTags.has(GTD_TAG.WAITING)) return attrs;
    return { ...attrs, waitingon: null };
  }

  /**
   * A non-empty `waitingon` is accepted only when the task ends the write tagged
   * `waiting` — by the resolved tag set when the spec touches tags, by the
   * current tags when it doesn't. Anything else is a contradiction the caller
   * wrote (leave the bucket AND name a blocker; name a blocker on an inbox
   * item), and it used to be resolved by silently dropping the field. An
   * explicit value vanishing without a word is indistinguishable from a dropped
   * parameter, so the write is refused whole and the task left untouched.
   *
   * A `null`/`''` waitingon is a clear, never a contradiction: the edit forms
   * send every field on save, so "leave waiting" arrives as `status: next` plus
   * `waitingOn: null`.
   */
  async #assertBlockerInWaiting(uuid, attrs, desiredTags) {
    if (!attrs.waitingon) return;
    const tags = desiredTags ?? new Set((await this.#readTask(uuid))?.tags || []);
    if (tags.has(GTD_TAG.WAITING)) return;
    throw blockerNeedsWaiting();
  }

  // `key:value` tokens for the MODIFY_ATTRS-recognized keys; `key:` (empty)
  // clears one. See EDIT_ATTRS for why anything else is dropped.
  #attrArgs(attrs) {
    const args = [];
    for (const [key, value] of Object.entries(attrs)) {
      if (!MODIFY_ATTRS.has(key)) continue;
      args.push(value === null || value === '' ? `${key}:` : `${key}:${value}`);
    }
    return args;
  }

  /**
   * The desired tag set as a Set, or null when the caller asked for no tag
   * change. `tags` sets the set outright (so no read of the current tags is
   * needed); `removeTags`/`addTags` then apply on top of it, or on top of the
   * current set when `tags` is absent — letting a caller replace wholesale,
   * adjust incrementally, or do both in one call.
   *
   * The caller renders this as the single `tags:` attribute (full-set
   * replacement), NEVER `+t`/`-t` tokens: in this Taskwarrior a hyphenated
   * `+gc-refine` token is parsed as replacement description text rather than a
   * tag, so it silently clobbers the description and never adds the tag.
   * `tags:` (empty) clears them all.
   */
  async #resolveTags(uuid, { tags, addTags, removeTags }) {
    const replacing = Array.isArray(tags);
    if (!replacing && !addTags.length && !removeTags.length) return null;
    const base = replacing ? tags : (await this.#readTask(uuid))?.tags || [];
    const remove = new Set(removeTags);
    const desired = new Set(base.filter((t) => !remove.has(t)));
    for (const t of addTags) if (!remove.has(t)) desired.add(t);
    return desired;
  }

  /**
   * The read half of a bulk modify: the `{ uuid, description }` rows `filter`
   * matches, so a caller sees what an apply would touch before it happens.
   * Writes nothing. Only list()'s filter keys are honoured.
   */
  async bulkPreview(filter = {}) {
    const only = Object.fromEntries(BULK_FILTER_KEYS.map((key) => [key, filter[key]]));
    const rows = await this.list(only);
    return rows.map(({ uuid, description }) => ({ uuid, description }));
  }

  /**
   * The write half: apply one modify `spec` to each of `uuids` — the exact list
   * a preview returned, never a filter, so a task that started matching after
   * the preview is not swept in. Each uuid runs through modify() on its own, so
   * every per-task guard holds; a refusal is recorded against its uuid and the
   * rest still run. Sequential, because every write takes the store lock.
   *
   * Answers `{ uuid, ok: true, task }` or `{ uuid, ok: false, error, code }`
   * per distinct uuid, in the order given.
   */
  async bulkModify(uuids, spec = {}) {
    this.#assertBulkRequest(uuids, spec);
    const results = [];
    for (const uuid of new Set(uuids)) results.push(await this.#bulkModifyOne(uuid, spec));
    return results;
  }

  #assertBulkRequest(uuids, spec) {
    assertNoStage(spec);
    if (uuids.length > BULK_MODIFY_LIMIT) throw bulkTooLarge(uuids.length);
    if (!this.#specHasChange(spec)) throw emptySpec();
  }

  // What modify() would act on: a replacement tag set (even an empty one — that
  // clears every tag), a non-empty add/remove list, or a recognized attribute.
  #specHasChange({ tags, addTags = [], removeTags = [], ...attrs }) {
    if (Array.isArray(tags) || addTags.length || removeTags.length) return true;
    return EDIT_ATTRS.some((key) => attrs[key] !== undefined);
  }

  // A uuid that doesn't resolve is reported as not-found up front, so it never
  // reaches a guard that would misreport it (a blocker check reads a missing
  // task as one with no blocker).
  async #bulkModifyOne(uuid, spec) {
    try {
      if (!FULL_UUID.test(uuid) || !(await this.#readTask(uuid))) throw taskNotFound(uuid);
      return { uuid, ok: true, task: await this.modify(uuid, spec) };
    } catch (err) {
      return { uuid, ok: false, error: err.message, code: err.code ?? null };
    }
  }

  /**
   * `task <uuid> delete` — the GTD "drop". Deleted tasks still export (with
   * `status:deleted`), so the serializer can surface them as `dropped`.
   */
  delete(uuid) {
    return this.#command(uuid, 'delete');
  }

  /**
   * Advance (or move back) a task along the coding-work flow: write `flowstage`
   * AND file the task in the bucket the store files the stage under, so the
   * stage and the bucket can't disagree.
   *
   * A bucket stage is one modify() — the stage merged into bucketMoveSpec — so
   * every guard on a bucket move applies, and a refusal (a started task parked
   * by a waiting stage) writes neither the bucket nor the stage. Leaving a
   * waiting stage drops the blocker through modify's own invariant.
   *
   * The last stage closes the task the way done() closes a flow task: it stamps the
   * stage, drops the bucket and blocker, and completes the task. A task already
   * completed keeps its status and end date, so this is how a ticket closed
   * before it was merged is unstuck.
   *
   * `null` leaves the flow: the stage is cleared and nothing else moves — the
   * bucket and any blocker stay as they were.
   *
   * The task is resolved through get() first, so input that is not uuid-shaped
   * is a not-found rather than a filter, and the writes address the one uuid it
   * resolved to.
   */
  async setFlowStage(uuid, stage) {
    const config = await this.flowConfig();
    if (stage !== null && !config.stages.includes(stage)) throw invalidStage(config.stages);
    const [task] = await this.get(uuid);
    if (!task) throw taskNotFound(uuid);
    if (stage === null) return this.#modify(task.uuid, { [STAGE_ATTR]: null });
    if (config.filing[stage].completes) return this.#merge(task, config);
    return this.#stampStage(task.uuid, stage, config.filing);
  }

  /**
   * Mark a flow task blocked on `on`: file it in waiting on that blocker while
   * its stage stays put, which is what isFlowBlocked reads as blocked. So the
   * blocker must differ from the one the stage already waits on — blocking a
   * dispatched task on the agent would mark nothing.
   *
   * The move is one modify(), so a started task is refused by the parking guard
   * and nothing is written. `note`, when given, is annotated after the move, so
   * a refused block leaves no note behind either.
   */
  async blockFlowTask(uuid, { on, note } = {}) {
    const { filing } = await this.flowConfig();
    const task = await this.#readOpenFlowTask(uuid, filing);
    const blocker = String(on ?? '').trim();
    assertFlowBlocker(blocker, task.flowstage, filing);
    const stored = await this.modify(task.uuid, { ...bucketMoveSpec(GTD_TAG.WAITING), waitingon: blocker });
    return note ? this.annotate(task.uuid, note) : stored;
  }

  /**
   * Clear a flow task's blocker by re-applying its own stage: the bucket and the
   * default blocker come back exactly as setFlowStage files them.
   */
  async unblockFlowTask(uuid) {
    const task = await this.#readOpenFlowTask(uuid, (await this.flowConfig()).filing);
    return this.setFlowStage(task.uuid, task.flowstage);
  }

  // The task a flow verb acts on: it must exist, carry a stage, and still be
  // open — merged has no bucket to block in, and a closed task no blocker. A
  // ticket asleep in the tickler counts as open; the bucket move wakes it.
  async #readOpenFlowTask(uuid, filing) {
    const [task] = await this.get(uuid);
    if (!task) throw taskNotFound(uuid);
    if (!task.flowstage) throw notFlowTask(uuid, 'has no flow stage — set one with set_flowstage first');
    if (filing[task.flowstage]?.completes || CLOSED_STATUSES.has(task.status)) {
      throw notFlowTask(uuid, `is closed (${task.flowstage}, ${task.status}) — only an open flow task can be blocked or unblocked`);
    }
    return task;
  }

  /**
   * Place a task directly above (`before`) or below (`after`) an anchor task in
   * the work order (byWorkOrder), by giving it a rank in the gap there. The
   * order is global — every pending task and ticklers too — so a move reads the
   * same in any filtered list both tasks appear in.
   *
   * Unranked tasks have no number to land between, so before a move the run of
   * unranked tasks down to the gap is ranked in its current (urgency) order:
   * the tasks the moved one passes keep their places. When a gap has closed,
   * every ranked task is respread first.
   *
   * Moves run one at a time: each reads the whole order and may write several
   * ranks, so two interleaved moves would each land on a stale order.
   */
  move(uuid, placement = {}) {
    const run = this.#moveQueue.then(() => this.#move(uuid, placement));
    this.#moveQueue = run.catch(() => {});
    return run;
  }

  async #move(uuid, placement) {
    const anchorRef = this.#assertPlacement(placement);
    const task = await this.#resolve(uuid);
    const anchor = await this.#resolve(anchorRef);
    if (task.uuid === anchor.uuid) throw invalidMove('a task cannot be anchored on itself');
    const order = await this.#workOrderWithout(task.uuid);
    const gap = gapBeside(order, anchor.uuid, anchorRef, placement);
    const rank = await this.#rankForGap(order, gap);
    return this.#writeRank(task.uuid, rank);
  }

  #assertPlacement(placement) {
    const named = MOVE_ANCHORS.filter((key) => placement[key] != null);
    if (named.length !== 1) throw invalidMove(`name exactly one of ${MOVE_ANCHORS.join(', ')}`);
    return placement[named[0]];
  }

  async #resolve(ref) {
    const [task] = await this.get(ref);
    if (!task) throw taskNotFound(ref);
    return task;
  }

  async #workOrderWithout(uuid) {
    const orderable = await this.export([RC_CONTEXT_NONE, ...FILTER_ORDERABLE]);
    return orderable.filter((t) => t.uuid !== uuid).sort(byWorkOrder);
  }

  // The rank for a task inserted at `gap` (the index it will take in `order`).
  async #rankForGap(order, gap) {
    await this.#rankThrough(order, gap - 1);
    return this.#fit(order, gap);
  }

  // Rank every unranked task in `order` up to index `last`, in place, each just
  // below the one before it. Unranked tasks sort after ranked ones, so they are
  // the tail and this only extends the ranked run.
  async #rankThrough(order, last) {
    for (let i = order.findIndex((t) => !hasRank(t)); i !== -1 && i <= last; i++) {
      order[i] = await this.#writeRank(order[i].uuid, await this.#fit(order, i));
    }
  }

  // A rank between order[gap - 1] and order[gap] (an absent or unranked one
  // leaves that side open), respreading the ranked run when the gap is closed.
  async #fit(order, gap) {
    const between = () => rankBetween(order[gap - 1]?.rank, order[gap]?.rank);
    let rank = between();
    if (rank === null) {
      await this.#respread(order);
      rank = between();
    }
    if (rank === null) throw invalidMove('no room left in the work order');
    return rank;
  }

  // Re-space every ranked task in `order` evenly, in place. The step narrows when
  // the run is too long for RANK_STEP to fit within RANK_LIMIT.
  async #respread(order) {
    const ranked = order.filter(hasRank);
    const step = Math.min(RANK_STEP, Math.floor(RANK_LIMIT / (ranked.length + 1)));
    for (const [i, task] of ranked.entries()) {
      const rank = (i + 1) * step;
      if (task.rank !== rank) Object.assign(task, await this.#writeRank(task.uuid, rank));
    }
  }

  #writeRank(uuid, rank) {
    return this.#command(uuid, 'modify', [`rank:${rank}`]);
  }

  /**
   * Every project with open tasks, with a count each, split into `buckets` by
   * the bucket each task sits in (a still-asleep one counts as `tickler`).
   * `archived` answers the archived projects instead, counting their open
   * tasks and stopped series — a project archived with nothing but a series in
   * it is still restorable. An archived task sits in no bucket, so those rows
   * carry the count alone.
   */
  async projects({ archived = false } = {}) {
    return archived ? this.#listArchivedProjects() : this.#listLiveProjects();
  }

  async #listLiveProjects() {
    const now = Date.now();
    const rows = {};
    for (const t of await this.export([`status:${STATUS.PENDING}`])) {
      const row = (rows[t.project || NO_PROJECT] ??= { count: 0, buckets: emptyBuckets() });
      row.count += 1;
      row.buckets[classifyBucket(t, now)] += 1;
    }
    return sortByProjectName(rows).map(([project, row]) => ({ project, ...row }));
  }

  async #listArchivedProjects() {
    const tasks = await this.export([RC_GC_OFF, PLUS_ARCHIVED, ...FILTER_OPEN_OR_SERIES]);
    const counts = {};
    for (const t of tasks) {
      const p = t.project || NO_PROJECT;
      counts[p] = (counts[p] || 0) + 1;
    }
    return sortByProjectName(counts).map(([project, count]) => ({ project, count }));
  }

  /**
   * A project with no task has nothing to write in the store, so without a
   * next action this only checks the name is free.
   */
  async createProject(project, { nextAction } = {}) {
    const name = parseNewProjectName(project);
    if (await this.#isProjectInUse(name)) throw projectExists(name);
    return { project: name, nextAction: await this.#addFirstNextAction(name, nextAction) };
  }

  async #isProjectInUse(name) {
    const listed = [...(await this.projects()), ...(await this.projects({ archived: true }))];
    return listed.some((p) => p.project === name);
  }

  async #addFirstNextAction(project, nextAction) {
    const title = String(nextAction ?? '').trim();
    return title ? this.add(title, { project, tags: [GTD_TAG.NEXT] }) : null;
  }

  /**
   * Subprojects move with it (`api.sub` → `gateway.sub`); completed work keeps
   * the name it was done under. Matched in-process, as archiving is, since
   * `project:api` would also take `api-utilities`.
   */
  async renameProject(project, to) {
    const from = parseProjectName(project);
    const name = parseNewProjectName(to);
    if (await this.#isProjectInUse(name)) throw projectExists(name);
    const rows = await this.#loadRenamableRows(from);
    await this.#moveToProject(rows, from, name);
    return { project: from, to: name, tasks: rows.length };
  }

  async #loadRenamableRows(project) {
    return [
      ...await this.#loadProjectRows(project, [RC_GC_OFF, ...FILTER_OPEN_OR_SERIES]),
      ...await this.#loadProjectRows(project, [RC_GC_OFF, PLUS_ARCHIVED, ...FILTER_OPEN_OR_SERIES]),
    ];
  }

  async #loadProjectRows(project, filter) {
    const rows = await this.export([RC_CONTEXT_NONE, ...filter]);
    return rows.filter((t) => isInProject(t, project));
  }

  async #moveToProject(rows, from, to) {
    for (const t of rows) await this.modify(t.uuid, { project: to + t.project.slice(from.length) });
  }

  /**
   * Archive a project: every open task of it and its subprojects is tagged
   * `archived` — out of every list, keeping its bucket so a restore returns it
   * there — and every recurring series in it is stopped. Taskwarrior cannot
   * pause a series (a `wait` on the template is inherited by each instance,
   * which then reads as a tickler), so a past `until` stops it; the series'
   * own end date is kept in an annotation for the restore.
   *
   * Series first. The read that finds them is gc-on, so Taskwarrior generates
   * every occurrence due by now before the stop; everything after it is gc-off,
   * so nothing is generated between the stop and the tagging — an instance
   * made then would inherit the tag uncounted.
   * A started task is stopped, since nothing in progress can be out of sight.
   */
  async archiveProject(project) {
    const name = parseProjectName(project);
    const series = await this.#loadProjectSeries(name, [`status:${STATUS.RECURRING}`]);
    for (const template of series) await this.#stopSeries(template);
    const open = await this.#loadProjectRows(name, [RC_GC_OFF, ...FILTER_OPEN]);
    await this.#stopStarted(open);
    await this.#tagArchived(open);
    return { project: name, tasks: open.length, series: series.length };
  }

  async #loadProjectSeries(project, filter) {
    return (await this.#loadProjectRows(project, filter)).filter(isSeriesTemplate);
  }

  async #stopSeries(template) {
    const keepUntil = template.until ? [END_OF_OPTIONS, `${SERIES_UNTIL_NOTE}${template.until}`] : null;
    if (keepUntil) await this.#run([RC_GC_OFF, template.uuid, 'annotate', ...keepUntil]);
    await this.#run([RC_GC_OFF, template.uuid, 'modify', PLUS_ARCHIVED, 'until:now']);
  }

  async #stopStarted(tasks) {
    const started = tasks.filter((t) => t.start).map((t) => t.uuid);
    if (started.length) await this.#run([RC_GC_OFF, RC_BULK_OFF, ...started, 'stop']);
  }

  async #tagArchived(tasks) {
    if (tasks.length) await this.#run([RC_GC_OFF, RC_BULK_OFF, ...tasks.map((t) => t.uuid), 'modify', PLUS_ARCHIVED]);
  }

  /**
   * Undo archiveProject: the tag comes off every archived task, and every
   * stopped series runs again with its own end date. Taskwarrior then catches
   * the series up, generating one instance per period it was stopped for;
   * those are dropped work, not a backlog, so each missed one (due before
   * today) is deleted and only the current occurrence is left.
   */
  async restoreProject(project) {
    const name = parseProjectName(project);
    const restoredAt = Date.now();
    const open = await this.#loadProjectRows(name, [PLUS_ARCHIVED, ...FILTER_OPEN]);
    await this.#untagArchived(open);
    const series = await this.#loadProjectSeries(name, [RC_GC_OFF, PLUS_ARCHIVED, ...FILTER_SERIES]);
    for (const template of series) await this.#resumeSeries(template);
    if (series.length) await this.#dropMissedOccurrences(name, series, restoredAt);
    return { project: name, tasks: open.length, series: series.length };
  }

  async #untagArchived(tasks) {
    if (tasks.length) await this.#run([RC_BULK_OFF, ...tasks.map((t) => t.uuid), 'modify', MINUS_ARCHIVED]);
  }

  async #resumeSeries(template) {
    const note = (template.annotations || []).find((a) => a.description.startsWith(SERIES_UNTIL_NOTE));
    const until = note ? note.description.slice(SERIES_UNTIL_NOTE.length) : '';
    await this.#run([template.uuid, 'modify', `status:${STATUS.RECURRING}`, MINUS_ARCHIVED, `until:${until}`]);
    if (note) await this.denotate(template.uuid, note.description);
  }

  async #dropMissedOccurrences(project, series, restoredAt) {
    const missed = await this.#listMissedOccurrences(project, series, restoredAt);
    if (missed.length) await this.#run([RC_BULK_OFF, ...missed.map((t) => t.uuid), 'delete']);
  }

  // The first gc-on read generates the catch-up; whatever it made for a day
  // already past is missed. A stamp is whole seconds, hence the floor.
  async #listMissedOccurrences(project, series, restoredAt) {
    const parents = new Set(series.map((t) => t.uuid));
    const since = Math.floor(restoredAt / 1000) * 1000;
    const startOfToday = new Date(restoredAt).setHours(0, 0, 0, 0);
    const generated = await this.#loadProjectRows(project, [`status:${STATUS.PENDING}`]);
    return generated.filter((t) => parents.has(t.parent)
      && parseTwDate(t.entry).getTime() >= since && parseTwDate(t.due).getTime() < startOfToday);
  }

  /**
   * A frozen, read-only facade over this service — the query methods only,
   * no mutations. Inject this into surfaces that must never write (the HTML
   * render path) so "the page can't mutate tasks" is structural, not a
   * convention to be remembered.
   */
  readOnly() {
    return Object.freeze({
      export: (filter) => this.export(filter),
      list: (opts) => this.list(opts),
      get: (uuid, opts) => this.get(uuid, opts),
      inbox: (opts) => this.inbox(opts),
      children: (uuid, opts) => this.children(uuid, opts),
      flowTasks: (opts) => this.flowTasks(opts),
      flowProgress: (opts) => this.flowProgress(opts),
      tickler: (opts) => this.tickler(opts),
      projects: (opts) => this.projects(opts),
      contractStatus: () => this.contractStatus(),
      flowConfig: () => this.flowConfig(),
    });
  }
}
