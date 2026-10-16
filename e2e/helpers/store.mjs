// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Store helpers for the E2E suite: seed fixtures and assert store outcomes
// THROUGH the test server's own HTTP API — never by poking Taskwarrior or the
// temp files directly. This is the store side of the suite's dual-assertion
// rule (every write test asserts the UI outcome AND the store outcome); a spec
// arranges with `seed.*` and verifies with `expectInList` / `expectNotInList`.
//
// All functions take Playwright's `request` (APIRequestContext); the baseURL
// from playwright.config.mjs makes the relative `/api/v1/...` paths resolve to
// the test server.
//
// resetStore: there is ONE test server process backed by ONE scratch store, and
// the config runs a single worker, so a deterministic per-test clean is just
// "drop every task that currently exists". We do NOT add a reset route to the
// server (app source is read-only to the suite) — we enumerate the live tasks
// via the read API and drop each via the existing drop route. Call it in a
// beforeEach so each test arranges its own world and depends on nothing prior.

import { expect } from '@playwright/test';

// The GTD list endpoints. `inbox` and `reference` wrap their array in
// { count, items }; the rest
// return a bare array. `unwrap` normalizes both to an array of task records.
const LIST_PATHS = {
  inbox: '/api/v1/tasks/inbox',
  next: '/api/v1/tasks/ready',
  someday: '/api/v1/tasks/someday',
  reference: '/api/v1/tasks/reference',
  waiting: '/api/v1/tasks/waiting',
  tickler: '/api/v1/tasks/tickler',
  all: '/api/v1/tasks',
};

function unwrap(body) {
  if (Array.isArray(body)) return body;
  if (body && Array.isArray(body.items)) return body.items;
  return [];
}

async function getJson(request, path) {
  const res = await request.get(path);
  expect(res.ok(), `GET ${path} -> ${res.status()}`).toBeTruthy();
  return res.json();
}

async function postJson(request, path, data) {
  const res = await request.post(path, data === undefined ? undefined : { data });
  expect(res.ok(), `POST ${path} -> ${res.status()}`).toBeTruthy();
  return res.json();
}

async function patchJson(request, path, data) {
  const res = await request.patch(path, { data });
  expect(res.ok(), `PATCH ${path} -> ${res.status()}`).toBeTruthy();
  return res.json();
}

// --- read the store back (list GETs) --------------------------------------

export async function listTasks(request, list) {
  const path = LIST_PATHS[list];
  if (!path) throw new Error(`unknown list: ${list}`);
  return unwrap(await getJson(request, path));
}

export async function expectInList(request, list, predicate) {
  const items = await listTasks(request, list);
  expect(
    items.some(predicate),
    `expected a task matching predicate in list "${list}" (had ${items.length})`,
  ).toBeTruthy();
}

export async function expectNotInList(request, list, predicate) {
  const items = await listTasks(request, list);
  expect(
    items.some(predicate),
    `expected NO task matching predicate in list "${list}" (had ${items.length})`,
  ).toBeFalsy();
}

// A convenience predicate factory: match by exact title.
export const byTitle = (title) => (t) => t.title === title;

// --- seed fixtures (one per common GTD shape) ------------------------------
// All go through POST /api/v1/tasks (creates an inbox item) then re-bucket via
// PATCH / the tickler route, so seeding exercises the real write path.

async function createInbox(request, title) {
  return postJson(request, '/api/v1/tasks', { title });
}

export const seed = {
  // Raw inbox capture (tag `in`).
  async inbox(request, title) {
    return createInbox(request, title);
  },
  // Next action.
  async next(request, title) {
    const t = await createInbox(request, title);
    return patchJson(request, `/api/v1/tasks/${t.id}`, { status: 'next' });
  },
  // Someday/maybe.
  async someday(request, title) {
    const t = await createInbox(request, title);
    return patchJson(request, `/api/v1/tasks/${t.id}`, { status: 'someday' });
  },
  // A project reference card — filed like a bucket, but not work.
  async reference(request, title) {
    const t = await createInbox(request, title);
    return patchJson(request, `/api/v1/tasks/${t.id}`, { status: 'reference' });
  },
  // A reference card scoped to a project (the nav groups cards by project).
  async projectReference(request, title, projectId) {
    const t = await createInbox(request, title);
    return patchJson(request, `/api/v1/tasks/${t.id}`, { status: 'reference', projectId });
  },
  // Waiting-on (waitingOn is required by the API for this status).
  async waiting(request, title, waitingOn = 'someone') {
    const t = await createInbox(request, title);
    return patchJson(request, `/api/v1/tasks/${t.id}`, { status: 'waiting', waitingOn });
  },
  // Tickler parked on a date (YYYY-MM-DD); drops off every list until the date.
  async tickler(request, title, date) {
    const t = await createInbox(request, title);
    return postJson(request, `/api/v1/tasks/${t.id}/tickler`, { date });
  },
  // A waiting-on item scoped to a project (the project page is the one list
  // whose edit modal can hold a waiting task).
  async projectWaiting(request, title, projectId, waitingOn = 'someone') {
    const t = await createInbox(request, title);
    return patchJson(request, `/api/v1/tasks/${t.id}`, { status: 'waiting', projectId, waitingOn });
  },
  // A next action scoped to a project.
  async projectTask(request, title, projectId) {
    const t = await createInbox(request, title);
    return patchJson(request, `/api/v1/tasks/${t.id}`, { status: 'next', projectId });
  },
  async projectSomeday(request, title, projectId) {
    const t = await createInbox(request, title);
    return patchJson(request, `/api/v1/tasks/${t.id}`, { status: 'someday', projectId });
  },
  // A next action pointing at a parent task (a reference card's chain step).
  async child(request, title, parentTaskId) {
    const t = await createInbox(request, title);
    return patchJson(request, `/api/v1/tasks/${t.id}`, { status: 'next', parentTaskId });
  },
  // A next action scoped to a (pre-existing) context — used by the Ready
  // filter-bar tests. The context must already exist (createContext) since the
  // PATCH validates it.
  async nextInContext(request, title, context) {
    const t = await createInbox(request, title);
    return patchJson(request, `/api/v1/tasks/${t.id}`, { status: 'next', context });
  },
};

// Move a task to a flow stage (POST /api/v1/tasks/:id/flowstage), which also
// files it in the bucket the stage implies.
export async function setFlowStage(request, id, stage) {
  return postJson(request, `/api/v1/tasks/${id}/flowstage`, { stage });
}

// Annotate a task (POST /api/v1/tasks/:id/annotate).
export async function annotate(request, id, note) {
  return postJson(request, `/api/v1/tasks/${id}/annotate`, { note });
}

// --- resource helpers (projects / contexts) -------------------------------
// Projects and contexts are created through the same write API the app uses.
// A project's id IS its name (the server slugs by name).

export async function createProject(request, name, outcome) {
  return postJson(request, '/api/v1/projects', outcome === undefined ? { name } : { name, outcome });
}

export async function createContext(request, label) {
  return postJson(request, '/api/v1/contexts', { label });
}

// The project detail payload (GET /api/v1/projects/:id) embeds `tasks` — used
// to store-assert that a clarified item landed under the project.
export async function getProject(request, id) {
  return getJson(request, `/api/v1/projects/${id}`);
}

// One task record by uuid (GET /api/v1/tasks/:id) — for store-asserting a
// task's status whichever list it now sits on, completed included.
export async function getTask(request, id) {
  return getJson(request, `/api/v1/tasks/${id}`);
}

// --- reset (per-test clean) -----------------------------------------------
// Drop every task the store currently holds. Pending tasks come from GET
// /api/v1/tasks; ticklers sit in TW `waiting` status (future `wait`) and are not
// pending, so we sweep the tickler list too. Completed tasks still show on the
// Done page, a card's chain and the flow board's merged column, so they are
// dropped as well. Uses the existing drop route.
export async function resetStore(request) {
  // Archived tasks are out of every list the drop loop reads, so a test that
  // stopped with a project archived would leak it. Restore them into sight first.
  await restoreArchivedProjects(request);
  const seen = new Set();
  for (const list of ['all', 'tickler']) {
    for (const t of await listTasks(request, list)) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      await dropTask(request, t.id);
    }
  }
  await dropCompleted(request);
  // Settings live in the JSON sidecar, not the task store, so dropping tasks
  // doesn't touch them: a test that PATCHes a threshold (settings.spec) would
  // otherwise leak that value into every later test in the same server process
  // — an inter-test dependence that surfaces under --repeat-each. Restore the
  // sidecar defaults (DEFAULT_SETTINGS in server/gtd/sidecar.mjs) so each test
  // starts from the same settings baseline. Contexts are additive-only and no
  // test asserts their absence, so they need no reset.
  await patchJson(request, '/api/v1/settings', {
    defaultContext: null,
    inboxAgeThresholdDays: 7,
    waitingAgeThresholdDays: 14,
    somedayAgeThresholdDays: 30,
  });
}

async function restoreArchivedProjects(request) {
  const res = await request.get('/api/v1/projects/archived');
  expect(res.ok(), `archived projects -> ${res.status()}`).toBeTruthy();
  for (const { project } of await res.json()) {
    const restored = await request.post(`/api/v1/projects/${encodeURIComponent(project)}/restore`);
    expect(restored.ok(), `restore ${project} -> ${restored.status()}`).toBeTruthy();
  }
}

async function dropTask(request, id) {
  const res = await request.post(`/api/v1/tasks/${id}/drop`);
  expect(res.ok(), `drop ${id} -> ${res.status()}`).toBeTruthy();
}

// The Done read caps its rows, so drop page by page until it reports none.
async function dropCompleted(request) {
  for (;;) {
    const { tasks } = await getJson(request, '/api/v1/done?days=0');
    if (tasks.length === 0) return;
    for (const t of tasks) await dropTask(request, t.uuid);
  }
}
