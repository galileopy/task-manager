// Waiting-on page (Elm.Waiting embedding TaskList). A flat list of tasks blocked
// elsewhere, each row showing a "Waiting on: <who>" line and the
// ROW_ACTIONS.full preset — here → Next / → Someday / Done / Drop render
// (→ Waiting is skipped because every row is already waiting). Dual assertion:
// UI (row leaves the list) AND store (via the list GETs).

import { test, expect } from '@playwright/test';
import { seed, resetStore, expectInList, expectNotInList, byTitle } from '../helpers/store.mjs';

// Waiting uses the non-compact row: article.comment, title in header span.who.
const row = (page, title) => page.locator('article.comment', { hasText: title });

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('lists seeded waiting items and shows their blocker', async ({ page, request }) => {
  const a = `waiting A ${Date.now()}`;
  const b = `waiting B ${Date.now()}`;
  await seed.waiting(request, a, 'Alice');
  await seed.waiting(request, b, 'Carol');

  await page.goto('/waiting.html');

  await expect(row(page, a)).toBeVisible();
  await expect(row(page, b)).toBeVisible();
  // The waiting-specific "Waiting on: <who>" line.
  await expect(row(page, a).getByText('Waiting on: Alice')).toBeVisible();
  await expect(row(page, b).getByText('Waiting on: Carol')).toBeVisible();
});

test('Done completes a waiting item', async ({ page, request }) => {
  const title = `waiting done ${Date.now()}`;
  await seed.waiting(request, title, 'Dave');

  await page.goto('/waiting.html');
  await row(page, title).getByRole('button', { name: 'Done' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'waiting', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('move → Next takes a task off waiting and into the next/ready list', async ({
  page,
  request,
}) => {
  const title = `waiting to next ${Date.now()}`;
  await seed.waiting(request, title, 'Erin');

  await page.goto('/waiting.html');
  await row(page, title).getByRole('button', { name: '→ Next' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectInList(request, 'next', byTitle(title));
  await expectNotInList(request, 'waiting', byTitle(title));
});
