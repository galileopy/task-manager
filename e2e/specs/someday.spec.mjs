// Someday / Maybe page (Elm.Someday embedding TaskList). A flat list of tasks
// parked in someday/maybe with the ROW_ACTIONS.full preset — here only
// → Next / → Waiting / Done / Drop render (→ Someday is skipped because every
// row is already someday). Dual assertion: UI (row leaves the list) AND store
// (via the list GETs). Plus the empty-state text when nothing is parked.

import { test, expect } from '@playwright/test';
import { seed, resetStore, expectInList, expectNotInList, byTitle } from '../helpers/store.mjs';

// Someday uses the non-compact row: article.comment, title in header span.who.
const row = (page, title) => page.locator('article.comment', { hasText: title });

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('lists seeded someday items', async ({ page, request }) => {
  const a = `someday A ${Date.now()}`;
  const b = `someday B ${Date.now()}`;
  await seed.someday(request, a);
  await seed.someday(request, b);

  await page.goto('/someday.html');

  await expect(row(page, a)).toBeVisible();
  await expect(row(page, b)).toBeVisible();
});

test('→ Next promotes a someday item into the next/ready list', async ({ page, request }) => {
  const title = `someday promote ${Date.now()}`;
  await seed.someday(request, title);

  await page.goto('/someday.html');
  await row(page, title).getByRole('button', { name: '→ Next' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectInList(request, 'next', byTitle(title));
  await expectNotInList(request, 'someday', byTitle(title));
});

test('Done completes a someday item', async ({ page, request }) => {
  const title = `someday done ${Date.now()}`;
  await seed.someday(request, title);

  await page.goto('/someday.html');
  await row(page, title).getByRole('button', { name: 'Done' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'someday', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('Drop deletes a someday item', async ({ page, request }) => {
  const title = `someday drop ${Date.now()}`;
  await seed.someday(request, title);

  await page.goto('/someday.html');
  await row(page, title).getByRole('button', { name: 'Drop' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'someday', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('shows the empty-state text when nothing is parked in someday', async ({ page, request }) => {
  // Store already reset in beforeEach → no someday items.
  await page.goto('/someday.html');
  await expect(page.getByText('Nothing is parked in someday/maybe.')).toBeVisible();
});
