// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Card page (Elm.Card over CatalogTable). One reference card and the chain of
// tasks pointing at it through gtdparent, read from GET /api/v1/card/:id. The
// card id arrives as the `?id=<uuid>` flag (host page reads
// window.location.search), mirroring the project page's `?project=`.
//
// The chain is in `[n/N]` order, not creation order, and a completed step stays
// on it as progress — so completing a row moves the progress line and leaves
// the row in place, struck through and with no actions.
//
// Dual assertion: UI (title, progress line, row order) AND store (the task's
// status via GET /api/v1/tasks/:id).

import { test, expect } from '@playwright/test';
import { seed, resetStore, getTask } from '../helpers/store.mjs';
import { row, menuAction } from '../helpers/table.mjs';

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

// Seeded second-step-first, so the page's order can only come from the prefix.
async function seedChain(request, stamp) {
  const card = await seed.reference(request, `card ${stamp}`);
  const second = await seed.child(request, `[2/2] second ${stamp}`, card.id);
  const first = await seed.child(request, `[1/2] first ${stamp}`, card.id);
  return { card, first, second };
}

test('?id= shows the card, its progress and its chain in [n/N] order', async ({ page, request }) => {
  const stamp = Date.now();
  const { card, first, second } = await seedChain(request, stamp);

  await page.goto(`/card.html?id=${card.id}`);

  await expect(page.locator('h1.js-card-title')).toHaveText(card.title);
  await expect(page.locator('.js-card-progress')).toHaveText('0 / 2 done');
  await expect(page.locator('table.task-table tr .desc')).toHaveText([first.title, second.title]);
});

test('Done on a chain step moves the progress and keeps the row, done', async ({ page, request }) => {
  const stamp = Date.now();
  const { card, first } = await seedChain(request, stamp);

  await page.goto(`/card.html?id=${card.id}`);
  await menuAction(page, first.title, 'Done');

  // UI: progress advances; the row stays on the chain with nothing left to do.
  await expect(page.locator('.js-card-progress')).toHaveText('1 / 2 done');
  await expect(row(page, first.title)).toBeVisible();
  await expect(row(page, first.title).locator('button.menu-toggle')).toHaveCount(0);
  // Store: the task is completed.
  expect((await getTask(request, first.id)).status).toBe('done');
});

test('a reference row on the Reference page opens its card', async ({ page, request }) => {
  const stamp = Date.now();
  const { card } = await seedChain(request, stamp);

  await page.goto('/reference.html');
  await row(page, card.title).getByRole('link', { name: card.title }).click();

  await expect(page).toHaveURL(`/card.html?id=${card.id}`);
  await expect(page.locator('h1.js-card-title')).toHaveText(card.title);
});

test('an unknown card id says so', async ({ page }) => {
  await page.goto('/card.html?id=00000000-0000-4000-8000-000000000000');
  await expect(page.getByText('Request failed (404)')).toBeVisible();
});
