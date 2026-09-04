// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The dashboard's row writes must land in the sidecar event log. They used to
// POST to the legacy /tasks/* routes, which mutate the store but append NO
// event — so everyday dashboard activity was invisible to GET /api/v1/events.
// After the migration each row write goes through /api/v1 (Api.elm), which logs.
//
// Each test drives the real dashboard UI, then reads the event log filtered to
// the task and asserts the action's event is present. The asserted type is one
// the SEED step never emits (completed / clarified / deferred are not produced
// by seeding a next or inbox item), so its presence proves the dashboard write
// logged it — not the seeding.

import { test, expect } from '@playwright/test';
import { seed, resetStore, byTitle, expectInList } from '../helpers/store.mjs';

const drow = (page, title) => page.locator('table.task-table tr', { hasText: title });
const chip = (page, label) => page.locator('button.tab-btn', { hasText: label });

async function eventTypes(request, taskId) {
  const res = await request.get(`/api/v1/events?task_id=${taskId}`);
  expect(res.ok()).toBeTruthy();
  return (await res.json()).map((e) => e.type);
}

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

// Done lives in the row menu for a non-started task; completeTask -> /complete
// logs `completed`, which seeding a next task never produces.
test('Done from the dashboard logs a completed event', async ({ page, request }) => {
  const title = `dash done ev ${Date.now()}`;
  const t = await seed.next(request, title);

  await page.goto('/dashboard.html');
  const row = drow(page, title);
  await row.locator('button.menu-toggle').click();
  await row.getByRole('button', { name: 'Done' }).click();
  await expect(row).toHaveCount(0);

  expect(await eventTypes(request, t.id)).toContain('completed');
});

// Someday from an inbox item re-buckets via PATCH; from `inbox` the server logs
// `clarified`, a type seeding an inbox item never produces.
test('Someday from the dashboard logs an event', async ({ page, request }) => {
  const title = `dash someday ev ${Date.now()}`;
  const t = await seed.inbox(request, title);

  await page.goto('/dashboard.html');
  await chip(page, 'Inbox').click();
  const row = drow(page, title);
  await row.locator('button.menu-toggle').click();
  await row.getByRole('button', { name: 'Someday' }).click();
  await expect(row).toHaveCount(0);

  expect(await eventTypes(request, t.id)).toContain('clarified');
});

// Tickler defer via tickTask -> /tickler logs `deferred`, which seeding a next
// task never produces.
test('Tickler from the dashboard logs a deferred event', async ({ page, request }) => {
  const title = `dash tick ev ${Date.now()}`;
  const date = '2099-01-01';
  const t = await seed.next(request, title);

  await page.goto('/dashboard.html');
  const row = drow(page, title);
  await row.locator('button.menu-toggle').click();
  await row.locator('button.tick-toggle').click();
  await row.locator('input.tick-input').fill(date);
  await row.locator('button.tick-set').click();
  await expect(row).toHaveCount(0);

  expect(await eventTypes(request, t.id)).toContain('deferred');
  await expectInList(request, 'tickler', byTitle(title));
});

// Start is the direct button on a non-started row; startTask -> /start logs the
// new `started` type.
test('Start from the dashboard logs a started event', async ({ page, request }) => {
  const title = `dash start ev ${Date.now()}`;
  const t = await seed.next(request, title);

  await page.goto('/dashboard.html');
  const row = drow(page, title);
  await row.getByRole('button', { name: 'start', exact: true }).click();

  await expect.poll(() => eventTypes(request, t.id)).toContain('started');
});

// Stop lives in the menu once the task is active; stopTask -> /stop logs
// `stopped`.
test('Stop from the dashboard logs a stopped event', async ({ page, request }) => {
  const title = `dash stop ev ${Date.now()}`;
  const t = await seed.next(request, title);

  await page.goto('/dashboard.html');
  const row = drow(page, title);
  await row.getByRole('button', { name: 'start', exact: true }).click();
  // Once active the direct button flips to Done; wait for it before opening the menu.
  await expect(row.getByRole('button', { name: 'done', exact: true })).toBeVisible();
  await row.locator('button.menu-toggle').click();
  await row.getByRole('button', { name: 'Stop', exact: true }).click();

  await expect.poll(() => eventTypes(request, t.id)).toContain('stopped');
});

// Note form -> annotateTask -> /annotate logs task_edited (the task stays put).
test('Note from the dashboard logs a task_edited event', async ({ page, request }) => {
  const title = `dash note ev ${Date.now()}`;
  const t = await seed.next(request, title);

  await page.goto('/dashboard.html');
  const row = drow(page, title);
  await row.locator('button.menu-toggle').click();
  await row.locator('button.annot-toggle').click();
  const input = row.locator('input.annot-input');
  await input.fill('an event note');
  await input.press('Enter');

  await expect.poll(() => eventTypes(request, t.id)).toContain('task_edited');
});
