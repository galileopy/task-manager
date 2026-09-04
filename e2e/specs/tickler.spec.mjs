// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Tickler page (Elm.Tickler over BucketPage + CatalogTable). Reads the `tickler`
// bucket of the dashboard view model and renders it as the shared catalog table.
//
// The return date is the row's due metaBit ("due <date> · +Nd") rather than the
// old right-hand "Returns <date>" label, and waking a task early is the row
// menu's "Next" (the old "Activate now"). Dual assertion throughout: each write
// checks the UI outcome (row disappears) AND the store outcome (list GETs).
//
// A tickler task is a task with a FUTURE `wait` date; TW 3.x flips it to
// `waiting` status so it drops off every active list until the date. We seed
// with a far-future date so the row stays put for the duration of the test.

import { test, expect } from '@playwright/test';
import { seed, resetStore, expectInList, expectNotInList, byTitle } from '../helpers/store.mjs';
import { row, menuAction } from '../helpers/table.mjs';

// Far-future so the seeded tickler never returns mid-run.
const RETURN_DATE = '2027-06-01';

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('lists seeded tickler items with their return date in the meta cell', async ({
  page,
  request,
}) => {
  const a = `tickler A ${Date.now()}`;
  const b = `tickler B ${Date.now()}`;
  await seed.tickler(request, a, RETURN_DATE);
  await seed.tickler(request, b, RETURN_DATE);

  await page.goto('/tickler.html');

  await expect(row(page, a)).toBeVisible();
  await expect(row(page, b)).toBeVisible();
  // The due metaBit carries the return date the old "Returns <date>" label did.
  // It renders in local time, so assert the shape ("due <date> · +Nd") rather
  // than the seeded UTC calendar day, which can land on either side of midnight.
  await expect(row(page, a).locator('td.c-meta')).toContainText(/due 2027-0[56]-\d\d .* · \+\d+d/);
});

test('Next ends the deferral and moves the task out of the tickler', async ({ page, request }) => {
  const title = `tickler activate ${Date.now()}`;
  await seed.tickler(request, title, RETURN_DATE);

  await page.goto('/tickler.html');
  await expect(row(page, title)).toBeVisible();
  await menuAction(page, title, 'Next');

  // UI: the row leaves the tickler list.
  await expect(row(page, title)).toHaveCount(0);
  // Store: gone from the tickler list, and awake in the next bucket.
  await expectNotInList(request, 'tickler', byTitle(title));
  await expectInList(request, 'next', byTitle(title));
});

test('Done completes a tickler task', async ({ page, request }) => {
  const title = `tickler done ${Date.now()}`;
  await seed.tickler(request, title, RETURN_DATE);

  await page.goto('/tickler.html');
  await menuAction(page, title, 'Done');

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'tickler', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('Drop deletes a tickler task', async ({ page, request }) => {
  const title = `tickler drop ${Date.now()}`;
  await seed.tickler(request, title, RETURN_DATE);

  await page.goto('/tickler.html');
  await menuAction(page, title, 'Drop');

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'tickler', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});
