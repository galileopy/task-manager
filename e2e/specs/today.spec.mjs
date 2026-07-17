// Today page (Elm.Today). Two panels ("Ready in the default context",
// "Overdue"), each embedding a TaskList with the ROW_ACTIONS.full preset
// (→ Next / → Waiting / → Someday / Done / Drop). We seed `next` actions with
// no context — the test store's defaultContext is null, so they land in the
// Ready panel. Dual assertion: UI (row leaves Ready) AND store (the moved task
// shows up in the target list).
//
// The "→ Waiting" move is the inline "waiting on whom?" widget: clicking it
// opens a row input; Set fires the PATCH with status=waiting + the blocker.

import { test, expect } from '@playwright/test';
import { seed, resetStore, expectInList, expectNotInList, byTitle } from '../helpers/store.mjs';

// Ready rows are the compact TaskList row: article.stack-tight with the title in
// a div and the action buttons underneath.
const row = (page, title) => page.locator('article.stack-tight', { hasText: title });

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

test('Done completes a ready task', async ({ page, request }) => {
  const title = `today done ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/today.html');
  await row(page, title).getByRole('button', { name: 'Done' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'next', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('Drop deletes a ready task', async ({ page, request }) => {
  const title = `today drop ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/today.html');
  await row(page, title).getByRole('button', { name: 'Drop' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'next', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('move → Someday re-buckets the task into someday', async ({ page, request }) => {
  const title = `today to someday ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/today.html');
  await row(page, title).getByRole('button', { name: '→ Someday' }).click();

  // UI: leaves the Ready panel.
  await expect(row(page, title)).toHaveCount(0);
  // Store: appears in the someday list, gone from ready.
  await expectInList(request, 'someday', byTitle(title));
  await expectNotInList(request, 'next', byTitle(title));
});

test('move → Waiting via the inline "waiting on whom?" input persists the blocker', async ({
  page,
  request,
}) => {
  const title = `today to waiting ${Date.now()}`;
  const blocker = `Bob ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/today.html');
  // Open the inline widget on this row, fill the blocker, submit.
  await row(page, title).getByRole('button', { name: '→ Waiting' }).click();
  const input = row(page, title).getByPlaceholder('Waiting on whom?');
  await expect(input).toBeVisible();
  await input.fill(blocker);
  await row(page, title).getByRole('button', { name: 'Set' }).click();

  // UI: leaves the Ready panel.
  await expect(row(page, title)).toHaveCount(0);
  // Store: in the waiting list with the blocker persisted (waitingOn field).
  await expectInList(
    request,
    'waiting',
    (t) => t.title === title && t.waitingOn === blocker,
  );
});
