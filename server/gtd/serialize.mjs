// The single boundary between a Taskwarrior export record and the TaskRecord
// shape the coder_c frontend consumes over /api/v1. Every field name here is
// load-bearing — the frontend reads them directly (see gtd-app/public/base.js
// `taskMetaFragments` and the view files), so renaming one breaks the UI.

import { TAG, TW_STATUS } from '@task-manager/shared/vocab';

const DAY_MS = 24 * 3600 * 1000;

// Tags that encode GTD state (or migration bookkeeping) rather than being
// user-facing labels. Stripped from the TaskRecord.tags array.
const RESERVED_TAGS = new Set(['in', 'next', 'waiting', 'someday', 'tick', 'legacy']);

// Record `status` values the frontend consumes.
const RECORD_STATUS = {
  DONE: 'done',
  DROPPED: 'dropped',
  INBOX: 'inbox',
  WAITING: 'waiting',
  SOMEDAY: 'someday',
  NEXT: 'next',
};

const PRIORITY_TW_TO_RECORD = { H: 'high', M: 'normal', L: 'low' };

// GTD state tags (a subset of RESERVED_TAGS) that map a task to a record status.
// Keys/values line up with the shared TAG vocab (statusOf reads IN/WAITING/
// SOMEDAY/NEXT); TAG.LEGACY is unused here but harmless.
const STATE_TAG = TAG;

// Taskwarrior stamps: 20260622T073516Z -> 2026-06-22T07:35:16Z (ISO-8601).
export function parseTwDate(s) {
  if (!s) return null;
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(s);
  if (!m) return null;
  return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`);
}

export function twToIso(s) {
  const d = parseTwDate(s);
  return d ? d.toISOString() : null;
}

// ISO-8601 (or a bare date) -> the compact UTC stamp Taskwarrior always
// accepts regardless of the configured dateformat. Used when writing due/wait.
export function isoToTw(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

const PRIORITY_RECORD_TO_TW = { high: 'H', normal: 'M', low: 'L' };

// Record priority (high/normal/low) -> TW (H/M/L). null/'' clears it.
export function priorityToTw(p) {
  if (p == null || p === '') return null;
  return PRIORITY_RECORD_TO_TW[p] ?? null;
}

function statusOf(tw) {
  if (tw.status === TW_STATUS.COMPLETED) return RECORD_STATUS.DONE;
  if (tw.status === TW_STATUS.DELETED) return RECORD_STATUS.DROPPED;
  const tags = new Set(tw.tags || []);
  if (tags.has(STATE_TAG.IN)) return RECORD_STATUS.INBOX;
  if (tags.has(STATE_TAG.WAITING)) return RECORD_STATUS.WAITING;
  if (tags.has(STATE_TAG.SOMEDAY)) return RECORD_STATUS.SOMEDAY;
  if (tags.has(STATE_TAG.NEXT)) return RECORD_STATUS.NEXT;
  return RECORD_STATUS.INBOX;
}

function userTags(tw) {
  return (tw.tags || []).filter((t) => !RESERVED_TAGS.has(t));
}

// Mirror server.mjs stripPrefix: dashed Linear refs leak into the description
// in this repo (see CLAUDE.md), so keep the title clean.
function stripPrefix(desc) {
  return String(desc ?? '')
    .replace(/^\+SA-\d+\s+/, '')
    .replace(/\s+\+SA-\d+$/, '');
}

export function toTaskRecord(tw) {
  const status = statusOf(tw);
  return {
    id: tw.uuid,
    title: stripPrefix(tw.description),
    status,
    projectId: tw.project ?? null,
    context: tw.context ?? null,
    energy: tw.energy ?? null,
    brainpower: tw.brainpower ?? null,
    timeEstimateMinutes: tw.estimate != null ? Number(tw.estimate) : null,
    waitingOn: tw.waitingon ?? null,
    notes: tw.gtdnote ?? null,
    deferUntil: twToIso(deferUntilTw(tw)),
    dueAt: twToIso(tw.due),
    // `end` is set on both done and delete — only surface it as completion.
    doneAt: tw.status === TW_STATUS.COMPLETED ? twToIso(tw.end) : null,
    priority: PRIORITY_TW_TO_RECORD[tw.priority] ?? null,
    tags: userTags(tw),
    parentTaskId: tw.gtdparent ?? null,
    createdAt: twToIso(tw.entry),
    updatedAt: twToIso(tw.modified),
  };
}

// ageDays measured from creation (entry), matching the NestJS original.
export function ageDays(record, nowMs) {
  if (!record.createdAt) return 0;
  return Math.max(0, Math.floor((nowMs - new Date(record.createdAt).getTime()) / DAY_MS));
}

export function withAgeDays(record, nowMs) {
  return { ...record, ageDays: ageDays(record, nowMs) };
}

// The date a deferred task returns on, as the raw TW stamp. `wait` is the
// primary gate; a `+tick` task carries its return date in `due` too, and may
// carry ONLY `due` (set by hand rather than via gtd_tickle) — such a task is
// still `status:pending`, so the date is the only thing that marks it asleep.
function deferUntilTw(tw) {
  if (tw.wait) return tw.wait;
  return (tw.tags || []).includes(TAG.TICK) ? tw.due ?? null : null;
}

// A future defer date means the task is sleeping in the tickler and should be
// hidden from every list except the tickler itself. Two entry points, one rule:
// the record shape for the /api/v1 read routes, the raw TW row for the
// dashboard partition (which never serializes).
export function isDeferredFuture(record, nowMs) {
  return record.deferUntil != null && new Date(record.deferUntil).getTime() > nowMs;
}

export function isDeferredFutureTw(tw, nowMs) {
  return isDeferredFuture({ deferUntil: twToIso(deferUntilTw(tw)) }, nowMs);
}
