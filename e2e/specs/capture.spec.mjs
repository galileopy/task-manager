// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Proving spec: the capture page (the simplest E3/E6 page — a form-centric Elm
// module, no task list). Codifies the E6 "quick-capture submit → appears in
// inbox" smoke line as a deterministic test. Dual assertion throughout: each
// write test checks the UI feedback AND the store (via the inbox list GET).
//
// The capture module is served at both /capture.html and /index.html (the same
// Elm.Capture program mounted on #elm-capture); we prove both mount points.

import { test, expect } from '@playwright/test';
import { resetStore, expectInList, byTitle } from '../helpers/store.mjs';

const INPUT = 'input[placeholder="What has your attention?"]';

// Each test arranges its own world; start every one from an empty store.
test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('capture page loads and mounts the Elm form', async ({ page }) => {
  await page.goto('/capture.html');
  // Elm's Browser.element REPLACES the #elm-capture mount node with its own
  // rendered tree, so the presence of the capture card + input (absent from the
  // static HTML, which ships an empty div) is proof the program mounted.
  await expect(page.locator('.capture-card')).toBeVisible();
  await expect(page.locator(INPUT)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Capture' })).toBeVisible();
});

test('submitting quick-capture creates a task: UI feedback + inbox store row', async ({
  page,
  request,
}) => {
  const title = `e2e capture ${Date.now()}`;

  await page.goto('/capture.html');
  await page.locator(INPUT).fill(title);
  await page.getByRole('button', { name: 'Capture' }).click();

  // UI outcome: the success banner appears and the input clears.
  await expect(page.getByText('captured')).toBeVisible();
  await expect(page.locator(INPUT)).toHaveValue('');

  // Store outcome: the task is in the inbox list served by the API.
  await expectInList(request, 'inbox', byTitle(title));
});

test('capture from /index.html (same module) also creates an inbox task', async ({
  page,
  request,
}) => {
  const title = `e2e index capture ${Date.now()}`;

  await page.goto('/index.html');
  await expect(page.locator(INPUT)).toBeVisible();
  await page.locator(INPUT).fill(title);
  await page.getByRole('button', { name: 'Capture' }).click();

  await expect(page.getByText('captured')).toBeVisible();
  await expectInList(request, 'inbox', byTitle(title));
});
