// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Today page (Elm.Today). Three count tiles over two panels ("Ready in the
// default context", "Overdue"), both rendering the shared catalog table over
// `GET /api/v1/today`. We seed `next` actions with no context — the test store's
// defaultContext is null, so they land in the Ready panel.
//
// Row actions live behind the per-row "⋯" popover; start/done is the row's
// always-visible default button. Dual assertion: UI (row leaves Ready) AND store
// (the moved task shows up in the target list).

import { test, expect } from '@playwright/test';
import { seed, resetStore, expectInList, expectNotInList, byTitle } from '../helpers/store.mjs';
import { row, menuAction, openRowForm } from '../helpers/table.mjs';

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('lists seeded next actions in the Ready panel', async ({ page, request }) => {
  const a = `today ready A ${Date.now()}`;
  const b = `today ready B ${Date.now()}`;
  await seed.next(request, a);
  await seed.next(request, b);

  await page.goto('/today.html');

  await expect(page.getByText('Ready in the default context')).toBeVisible();
  await expect(row(page, a)).toBeVisible();
  await expect(row(page, b)).toBeVisible();
});

test('the count tiles report the inbox, ready and overdue totals', async ({ page, request }) => {
  await seed.next(request, `today counted ${Date.now()}`);
  await seed.inbox(request, `today uncaptured ${Date.now()}`);

  await page.goto('/today.html');

  const tile = (label) => page.locator('article', { hasText: label }).locator('strong');
  await expect(tile('Inbox')).toHaveText('1');
  await expect(tile('Ready')).toHaveText('1');
  await expect(tile('Overdue')).toHaveText('0');
});

test('Done completes a ready task', async ({ page, request }) => {
  const title = `today done ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/today.html');
  await menuAction(page, title, 'Done');

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'next', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('Drop deletes a ready task', async ({ page, request }) => {
  const title = `today drop ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/today.html');
  await menuAction(page, title, 'Drop');

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'next', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('Someday re-buckets the task into someday', async ({ page, request }) => {
  const title = `today to someday ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/today.html');
  await menuAction(page, title, 'Someday');

  // UI: leaves the Ready panel.
  await expect(row(page, title)).toHaveCount(0);
  // Store: appears in the someday list, gone from ready.
  await expectInList(request, 'someday', byTitle(title));
  await expectNotInList(request, 'next', byTitle(title));
});

// The two panels are not disjoint: a `next` action past its due date is both
// ready and overdue, so it renders in both. Row UI state is keyed by uuid, so a
// single shared table model opened that task's menu in BOTH panels at once —
// hence a table model per panel, which is what the pre-catalog card version had.
test('a task in both panels opens its menu only in the panel clicked', async ({ page, request }) => {
  const title = `today in both panels ${Date.now()}`;
  const t = await seed.next(request, title);
  await request.patch(`/api/v1/tasks/${t.id}`, { data: { dueAt: '2020-01-01T00:00:00.000Z' } });

  await page.goto('/today.html');

  const panel = (i) => page.locator('.panel').nth(i);
  const panelRow = (i) => panel(i).locator('table.task-table tr', { hasText: title });
  // Precondition: the same task really is in both panels.
  await expect(panelRow(0)).toHaveCount(1);
  await expect(panelRow(1)).toHaveCount(1);

  await panelRow(0).locator('button.menu-toggle').click();
  await expect(panel(0).locator('.menu-pop')).toHaveCount(1);
  await expect(panel(1).locator('.menu-pop')).toHaveCount(0);
});

test('Waiting… via the inline blocker input persists the blocker', async ({ page, request }) => {
  const title = `today to waiting ${Date.now()}`;
  const blocker = `Bob ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/today.html');
  const r = await openRowForm(page, title, 'waiting-toggle');
  const input = r.locator('input.waiting-input');
  await expect(input).toBeVisible();
  await input.fill(blocker);
  await r.locator('button.waiting-set').click();

  // UI: leaves the Ready panel.
  await expect(row(page, title)).toHaveCount(0);
  // Store: in the waiting list with the blocker persisted (waitingOn field).
  await expectInList(request, 'waiting', (t) => t.title === title && t.waitingOn === blocker);
});
