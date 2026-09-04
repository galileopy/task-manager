// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Waiting-on page (Elm.Waiting over BucketPage + CatalogTable). Reads the
// `waiting` bucket of the dashboard view model and renders it as the shared
// catalog table. Each row surfaces its blocker ("Waiting on: <who>") under the
// title, and the menu's "Blocker…" item opens the inline waiting form prefilled
// with the current blocker.
//
// Leaving the bucket is the menu's "Next": the server clears `waitingon`
// whenever the `waiting` tag comes off, so that move already is "no longer
// blocked". Dual assertion: UI (row leaves the list) AND store (list GETs).

import { test, expect } from '@playwright/test';
import { seed, resetStore, expectInList, expectNotInList, byTitle } from '../helpers/store.mjs';
import { row, menuAction, openRowForm } from '../helpers/table.mjs';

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
  await expect(row(page, a).getByText('Waiting on: Alice')).toBeVisible();
  await expect(row(page, b).getByText('Waiting on: Carol')).toBeVisible();
});

test('Done completes a waiting item', async ({ page, request }) => {
  const title = `waiting done ${Date.now()}`;
  await seed.waiting(request, title, 'Dave');

  await page.goto('/waiting.html');
  await menuAction(page, title, 'Done');

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'waiting', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('Next takes a task off waiting and into the next/ready list', async ({ page, request }) => {
  const title = `waiting to next ${Date.now()}`;
  await seed.waiting(request, title, 'Erin');

  await page.goto('/waiting.html');
  await menuAction(page, title, 'Next');

  await expect(row(page, title)).toHaveCount(0);
  await expectInList(request, 'next', byTitle(title));
  await expectNotInList(request, 'waiting', byTitle(title));
});

// Leaving the bucket must take the blocker with it, or the task keeps rendering
// "waiting on Erin" from its next/ready row.
test('Next clears the stored blocker', async ({ page, request }) => {
  const title = `waiting clears blocker ${Date.now()}`;
  await seed.waiting(request, title, 'Erin');

  await page.goto('/waiting.html');
  await menuAction(page, title, 'Next');

  await expect(row(page, title)).toHaveCount(0);
  await expectInList(request, 'next', (t) => t.title === title && !t.waitingOn);
});

test('Blocker… renames who the task is waiting on', async ({ page, request }) => {
  const title = `waiting edit blocker ${Date.now()}`;
  await seed.waiting(request, title, 'Alice');

  await page.goto('/waiting.html');
  await expect(row(page, title).getByText('Waiting on: Alice')).toBeVisible();

  const r = await openRowForm(page, title, 'waiting-toggle');

  // The form prefills with the current blocker — that is what makes this an
  // edit rather than a blank re-entry into the bucket.
  const input = r.locator('input.waiting-input');
  await expect(input).toHaveValue('Alice');

  await input.fill('Bob');
  await r.locator('button.waiting-set').click();

  // Stays on the page (still waiting), with the new blocker.
  await expect(row(page, title).getByText('Waiting on: Bob')).toBeVisible();
  await expectInList(request, 'waiting', (t) => t.title === title && t.waitingOn === 'Bob');
});
