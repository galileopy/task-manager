// Tickler list page (Elm.Tickler embedding TaskList). Codifies the E6 tickler
// smoke lines: the page lists deferred tasks with a "Returns <date>" label, and
// the ROW_ACTIONS.tickler preset (Activate now / Done / Drop) each write through
// to the store. Dual assertion throughout: each write test checks the UI outcome
// (row disappears) AND the store outcome (via the list GETs).
//
// A tickler task is a task with a FUTURE `wait` date; TW 3.x flips it to
// `waiting` status so it drops off every active list until the date. We seed
// with a far-future date so the row stays put for the duration of the test.

import { test, expect } from '@playwright/test';
import { seed, resetStore, expectInList, expectNotInList, byTitle } from '../helpers/store.mjs';

// Far-future so the seeded tickler never returns mid-run.
const RETURN_DATE = '2027-06-01';

// Locate the row article carrying a given title (tickler uses the non-compact
// `article.comment` row: header span.who = title, right-hand span = the label).
const row = (page, title) => page.locator('article.comment', { hasText: title });

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('lists seeded tickler items with a "Returns <date>" label', async ({ page, request }) => {
  const a = `tickler A ${Date.now()}`;
  const b = `tickler B ${Date.now()}`;
  await seed.tickler(request, a, RETURN_DATE);
  await seed.tickler(request, b, RETURN_DATE);

  await page.goto('/tickler.html');

  await expect(row(page, a)).toBeVisible();
  await expect(row(page, b)).toBeVisible();
  // The tickler-specific right-hand label. Dates.format renders "Jun 1, 2027".
  await expect(row(page, a).getByText(/^Returns /)).toBeVisible();
});

test('Activate now clears the defer and moves the task out of the tickler', async ({
  page,
  request,
}) => {
  const title = `tickler activate ${Date.now()}`;
  await seed.tickler(request, title, RETURN_DATE);

  await page.goto('/tickler.html');
  await expect(row(page, title)).toBeVisible();
  await row(page, title).getByRole('button', { name: 'Activate now' }).click();

  // UI: the row leaves the tickler list.
  await expect(row(page, title)).toHaveCount(0);
  // Store: gone from the tickler list; deferUntil cleared so it is a plain
  // pending task again (no GTD-state tag → the API reports it in the inbox).
  await expectNotInList(request, 'tickler', byTitle(title));
  await expectInList(request, 'inbox', byTitle(title));
});

test('Done completes a tickler task', async ({ page, request }) => {
  const title = `tickler done ${Date.now()}`;
  await seed.tickler(request, title, RETURN_DATE);

  await page.goto('/tickler.html');
  await row(page, title).getByRole('button', { name: 'Done' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'tickler', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('Drop deletes a tickler task', async ({ page, request }) => {
  const title = `tickler drop ${Date.now()}`;
  await seed.tickler(request, title, RETURN_DATE);

  await page.goto('/tickler.html');
  await row(page, title).getByRole('button', { name: 'Drop' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'tickler', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});
