// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The single boundary between a Taskwarrior export record and the TaskRecord
// shape the coder_c frontend consumes over /api/v1. Every field name here is
// load-bearing — the frontend reads them directly (see gtd-app/public/base.js
// `taskMetaFragments` and the view files), so renaming one breaks the UI.

import { TAG, TW_STATUS } from '../../shared/vocab.js';
import { classifyState, deferUntilTw, parseTwDate, twToIso, isDeferredFutureTw } from '../../mcp/services/gtd-state.mjs';

// Date + tickler primitives and the GTD-state classifier are owned by
// @task-manager/mcp/gtd-state — the single spelling shared with TaskService and
// the dashboard partition. Re-exported here so this module's long-standing
// consumers (server.mjs, api.mjs) keep importing them from serialize.
export { parseTwDate, twToIso, isDeferredFutureTw };

const DAY_MS = 24 * 3600 * 1000;

// Tags that encode GTD state (or migration bookkeeping) rather than being
// user-facing labels. Stripped from the TaskRecord.tags array.
const RESERVED_TAGS = new Set(Object.values(TAG));

// Record `status` values the frontend consumes.
const RECORD_STATUS = {
  DONE: 'done',
  DROPPED: 'dropped',
  INBOX: 'inbox',
  WAITING: 'waiting',
  SOMEDAY: 'someday',
  REFERENCE: 'reference',
  NEXT: 'next',
};

const PRIORITY_TW_TO_RECORD = { H: 'high', M: 'normal', L: 'low' };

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

// A record's status: the terminal TW statuses first, then the shared GTD-state
// classifier for anything still live (its values line up with RECORD_STATUS —
// inbox/next/waiting/someday/reference, topic-tagged-or-bare falling into inbox).
function statusOf(tw) {
  if (tw.status === TW_STATUS.COMPLETED) return RECORD_STATUS.DONE;
  if (tw.status === TW_STATUS.DELETED) return RECORD_STATUS.DROPPED;
  return classifyState(tw);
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
    flowStage: tw.flowstage ?? null,
    rank: tw.rank ?? null,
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

// A future defer date means the task is sleeping in the tickler and should be
// hidden from every list except the tickler itself. The record-shape rule for
// the /api/v1 read routes; the raw-TW-row twin (isDeferredFutureTw) lives in
// @task-manager/mcp/gtd-state and is re-exported above for the dashboard
// partition, which never serializes.
export function isDeferredFuture(record, nowMs) {
  return record.deferUntil != null && new Date(record.deferUntil).getTime() > nowMs;
}
