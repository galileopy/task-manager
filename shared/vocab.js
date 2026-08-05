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
  DONE: 'done',
  DROPPED: 'dropped',
});

// Taskwarrior tags that carry GTD state.
export const TAG = Object.freeze({
  IN: 'in',
  NEXT: 'next',
  WAITING: 'waiting',
  SOMEDAY: 'someday',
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
  // This status is exactly the tickler set: deferred, and absent from every
  // pending query.
  WAITING: 'waiting',
});
