// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Reference page (Elm.Reference over BucketPage + CatalogTable). Reads the
// `reference` bucket of the dashboard view model. A reference card is a
// project's links/paths/resume commands, not work — so it lists here and NOT in
// the inbox, which is where a card used to land before `reference` was a state.
//
// Dual assertion: UI (the row shows on one page and not the other) AND store
// (via the list GETs).

import { test, expect } from '@playwright/test';
import { seed, resetStore, expectInList, expectNotInList, byTitle } from '../helpers/store.mjs';
import { row } from '../helpers/table.mjs';

// The Inbox page renders its rows as comment cards, not catalog table rows.
const inboxRow = (page, title) => page.locator('article.comment', { hasText: title });

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('a reference card lists on the Reference page and not in the inbox', async ({ page, request }) => {
  const title = `reference card ${Date.now()}`;
  const capture = `inbox capture ${Date.now()}`;
  await seed.reference(request, title);
  await seed.inbox(request, capture);

  await page.goto('/reference.html');
  await expect(row(page, title)).toBeVisible();

  // Wait on a real inbox row first, so the absence below is read from a loaded
  // list rather than from a page that has not rendered yet.
  await page.goto('/inbox.html');
  await expect(inboxRow(page, capture)).toBeVisible();
  await expect(inboxRow(page, title)).toHaveCount(0);

  await expectInList(request, 'reference', byTitle(title));
  await expectNotInList(request, 'inbox', byTitle(title));
});

test('shows the empty-state text when there are no reference cards', async ({ page }) => {
  await page.goto('/reference.html');
  await expect(page.getByText('No reference cards.')).toBeVisible();
});
