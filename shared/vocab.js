// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Shared GTD vocabulary — the contract between the app (browser) and the
// backends (Node). Imported by Node via the `@task-manager/shared` workspace package
// (`@task-manager/shared/vocab`) and by the browser via the server-served URL
// `/shared/vocab.js`. These strings ARE the wire + Taskwarrior contract:
// changing one changes API responses and the tags written to Taskwarrior.

// GTD clarify outcomes / task states (sent by the app, mapped by the server).
export const STATUS = Object.freeze({
  INBOX: 'inbox',
  NEXT: 'next',
  WAITING: 'waiting',
  SOMEDAY: 'someday',
  // A project's reference card — its links, paths and resume commands. Filed
  // like a bucket, but it holds no work, so no list of work shows it.
  REFERENCE: 'reference',
  DONE: 'done',
  DROPPED: 'dropped',
});

// Taskwarrior tags that carry GTD state.
export const TAG = Object.freeze({
  IN: 'in',
  NEXT: 'next',
  WAITING: 'waiting',
  SOMEDAY: 'someday',
  REFERENCE: 'reference',
  TICK: 'tick',
  LEGACY: 'legacy',
});

// Taskwarrior native `status:` values.
export const TW_STATUS = Object.freeze({
  PENDING: 'pending',
  COMPLETED: 'completed',
  DELETED: 'deleted',
  // Taskwarrior's own `waiting` status, set by a future `wait` date — NOT the
  // GTD `waiting` bucket (that is TAG.WAITING, and those tasks are `pending`).
  // Deferred, and absent from every pending query — but NOT the whole tickler
  // set: a `+tick` task dated by `due` alone stays `pending`. Reading the
  // tickler as this status is what once hid such a task from every view; ask
  // TaskService.tickler() for the set instead of filtering on this.
  WAITING: 'waiting',
});

// The coding-work flow a task moves through, in order — the stages the
// `flowstage` UDA holds (uda.flowstage.values in mcp/taskrc.contract-snippet;
// keep the two in sync). Ordered, so a UI can render every step and place the
// current one among them.
export const FLOW_STAGES = Object.freeze(['queued', 'refined', 'dispatched', 'reviewed', 'merged']);
