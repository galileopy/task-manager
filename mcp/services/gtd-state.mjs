// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The one classifier: which GTD bucket a Taskwarrior row belongs to, and the
// tickler-deferral rule that decides whether a deferred row is awake yet.
//
// This is the single spelling of "what state is this task" shared by every
// surface — TaskService.inbox() (→ the list_inbox tool and the REST
// /tasks/inbox route) and the server's dashboard partition + record serializer.
// Before it existed, the partition and the serializer each spelled the rule out
// and drifted: a pending task carrying only a topic tag (no GTD-state tag) read
// as inbox for the serializer but fell into no bucket in the partition, so it
// vanished from the dashboard while still showing over REST (bug 1e131cf6).
//
// Pure and dependency-light (no CLI, no @task-manager/shared import), so the
// standalone stdio MCP stays lean. The GTD tag strings are mirrored from
// @task-manager/shared/vocab TAG — keep the two in sync (same rule as
// TaskService's local GTD_TAG).

const TAG = {
  IN: 'in',
  NEXT: 'next',
  WAITING: 'waiting',
  SOMEDAY: 'someday',
  REFERENCE: 'reference',
  TICK: 'tick',
};

// GTD buckets a pending task classifies into. Values match the frontend's
// STATUS vocabulary and the dashboard's bucket keys.
export const STATE = Object.freeze({
  INBOX: 'inbox',
  NEXT: 'next',
  WAITING: 'waiting',
  SOMEDAY: 'someday',
  REFERENCE: 'reference',
});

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

/**
 * The GTD bucket a task's tags place it in — inbox / next / waiting / someday /
 * reference.
 *
 * A GTD-state tag wins (IN first, matching the dashboard and serializer
 * precedence). REFERENCE comes straight after it: a reference card is not work,
 * so a stray next/waiting/someday tag beside it must not put it on a work list. Anything else — a bare task OR one carrying only topic tags —
 * falls into the inbox, so a capture is never silently dropped. This answers
 * "what state is it", independent of whether a deferred task is awake yet;
 * callers layer isDeferredFutureTw on top to hide a still-asleep tickler.
 */
export function classifyState(tw) {
  const tags = new Set(tw.tags || []);
  if (tags.has(TAG.IN)) return STATE.INBOX;
  if (tags.has(TAG.REFERENCE)) return STATE.REFERENCE;
  if (tags.has(TAG.WAITING)) return STATE.WAITING;
  if (tags.has(TAG.SOMEDAY)) return STATE.SOMEDAY;
  if (tags.has(TAG.NEXT)) return STATE.NEXT;
  return STATE.INBOX;
}

// The raw TW stamp a deferred task returns on. `wait` is the primary gate; a
// `+tick` task carries its return date in `due` too, and may carry ONLY `due`
// (set by hand rather than via tickle) — that row is still status:pending, so
// the date is the only thing marking it asleep.
export function deferUntilTw(tw) {
  if (tw.wait) return tw.wait;
  return (tw.tags || []).includes(TAG.TICK) ? tw.due ?? null : null;
}

// Is the task sleeping in the tickler — a return date still in the future? Such
// a row is hidden from every bucket except the tickler itself.
export function isDeferredFutureTw(tw, nowMs) {
  const at = parseTwDate(deferUntilTw(tw));
  return at != null && at.getTime() > nowMs;
}
