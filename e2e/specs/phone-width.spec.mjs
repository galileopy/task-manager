// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Every page fits a phone: at a 390px viewport nothing scrolls sideways. A
// task table grows to fit its cells, and five cells (copy id, title, meta,
// start, actions) do not share 360px, so below phone width each row wraps
// into a block instead. A title or note with no break opportunity is the
// worst case, so the seeds carry one. The Flow board's own case lives in
// flow.spec.

import { test, expect } from '@playwright/test';
import { seed, resetStore, createProject, annotate } from '../helpers/store.mjs';

const unbroken = 'https://example.com/a/path/that/runs/far/wider/than/any/phone/screen/is/wide';

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

for (const path of [
  '/dashboard.html',
  '/someday.html',
  '/waiting.html',
  '/tickler.html',
  '/ready.html',
  '/reference.html',
  '/projects.html',
]) {
  test(`${path} does not scroll sideways at 390px`, async ({ page, request }) => {
    // Arrange
    const stamp = Date.now();
    const title = `a task whose title runs longer than a phone screen is wide ${stamp}`;
    const tasks = [
      await seed.next(request, title),
      await seed.someday(request, title),
      await seed.waiting(request, title),
      await seed.tickler(request, title, '2099-01-01'),
      await seed.reference(request, title),
    ];
    for (const t of tasks) await annotate(request, t.id, unbroken);
    const project = `a-long-project-name-${stamp}`;
    await createProject(request, project, 'an outcome that also runs longer than a phone screen');
    await seed.projectTask(request, title, project);
    await page.setViewportSize({ width: 390, height: 900 });

    // Act
    await page.goto(path);
    await page.locator('table.task-table tr').first().waitFor();
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);

    // Assert
    expect(scrollWidth).toBeLessThanOrEqual(390);
  });
}

// The Projects page's Archived section is a second table under the live one.
// Restored at the end: an archived task is hidden from the read API resetStore
// enumerates, so it would outlive the reset.
test('/projects.html with the Archived section open does not scroll sideways at 390px', async ({
  page,
  request,
}) => {
  // Arrange
  const project = `an-archived-project-name-that-runs-wider-than-a-phone-${Date.now()}`;
  await createProject(request, project, 'archived');
  await seed.projectTask(request, `work in ${project}`, project);
  const encoded = encodeURIComponent(project);
  expect((await request.post(`/api/v1/projects/${encoded}/archive`)).ok()).toBeTruthy();
  await page.setViewportSize({ width: 390, height: 900 });

  try {
    // Act
    await page.goto('/projects.html');
    await page.locator('details.archived-projects summary').click();
    await page.locator('details.archived-projects tr').first().waitFor();
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);

    // Assert
    expect(scrollWidth).toBeLessThanOrEqual(390);
  } finally {
    await request.post(`/api/v1/projects/${encoded}/restore`);
  }
});
