// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Someday / Maybe page (Elm.Someday over BucketPage + CatalogTable). Reads the
// `someday` bucket of the dashboard view model and renders it as the shared
// catalog table: rows are `tr` in `table.task-table`, and the row actions live
// behind the per-row "⋯" popover. "Someday" is absent from that menu here —
// every row on this page is already there (hideSomeday).
//
// Dual assertion: UI (row leaves the list) AND store (via the list GETs). Plus
// the empty-state text when nothing is parked.

import { test, expect } from '@playwright/test';
import { seed, resetStore, expectInList, expectNotInList, byTitle } from '../helpers/store.mjs';
import { row, menuAction } from '../helpers/table.mjs';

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

test('the menu offers no Someday item — every row is already there', async ({ page, request }) => {
  const title = `someday no-op ${Date.now()}`;
  await seed.someday(request, title);

  await page.goto('/someday.html');
  await row(page, title).locator('button.menu-toggle').click();

  await expect(row(page, title).getByRole('button', { name: 'Someday' })).toHaveCount(0);
});

test('Next promotes a someday item into the next/ready list', async ({ page, request }) => {
  const title = `someday promote ${Date.now()}`;
  await seed.someday(request, title);

  await page.goto('/someday.html');
  await menuAction(page, title, 'Next');

  await expect(row(page, title)).toHaveCount(0);
  await expectInList(request, 'next', byTitle(title));
  await expectNotInList(request, 'someday', byTitle(title));
});

test('Done completes a someday item', async ({ page, request }) => {
  const title = `someday done ${Date.now()}`;
  await seed.someday(request, title);

  await page.goto('/someday.html');
  await menuAction(page, title, 'Done');

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'someday', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('Drop deletes a someday item', async ({ page, request }) => {
  const title = `someday drop ${Date.now()}`;
  await seed.someday(request, title);

  await page.goto('/someday.html');
  await menuAction(page, title, 'Drop');

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'someday', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('shows the empty-state text when nothing is parked in someday', async ({ page, request }) => {
  // Store already reset in beforeEach → no someday items.
  await page.goto('/someday.html');
  await expect(page.getByText('Nothing is parked in someday/maybe.')).toBeVisible();
});
