// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Flow breadcrumb (Catalog.flowCrumb) — the ordered row of flow stages every
// catalog table draws under a staged task's title: earlier stages passed, the
// current one highlighted, later ones plain. A task with no flow stage gets no
// breadcrumb element at all.
//
// Read-only: nothing here writes through the UI, so the store side is the seed
// itself (setFlowStage), asserted through the dashboard view model the page
// renders.

import { test, expect } from '@playwright/test';
import { seed, resetStore, setFlowStage } from '../helpers/store.mjs';

const drow = (page, title) => page.locator('table.task-table tr', { hasText: title });
const chip = (page, label) => page.locator('button.tab-btn', { hasText: label });
const steps = (page, title) => drow(page, title).locator('.flow-crumb .flow-crumb-step');

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('a dispatched task shows every stage, earlier passed and dispatched current', async ({
  page,
  request,
}) => {
  const title = `crumb dispatched ${Date.now()}`;
  const task = await seed.next(request, title);
  await setFlowStage(request, task.id, 'dispatched');

  await page.goto('/');
  // Dispatch files the task under Waiting (on the agent).
  await chip(page, 'Waiting').click();

  await expect(steps(page, title)).toHaveText(['queued', 'refined', 'dispatched', 'self-review', 'in-review', 'merged']);
  const step = (n) => steps(page, title).nth(n);
  for (const n of [0, 1]) {
    await expect(step(n)).toHaveClass(/\bis-passed\b/);
    await expect(step(n)).not.toHaveClass(/\bis-current\b/);
  }
  await expect(step(2)).toHaveClass(/\bis-current\b/);
  await expect(step(2)).toHaveAttribute('aria-current', 'step');
  for (const n of [3, 4, 5]) {
    await expect(step(n)).not.toHaveClass(/\bis-(passed|current)\b/);
  }
});

test('a task with no flow stage has no breadcrumb', async ({ page, request }) => {
  const title = `crumb unstaged ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/');

  await expect(drow(page, title)).toBeVisible();
  await expect(drow(page, title).locator('.flow-crumb')).toHaveCount(0);
});
