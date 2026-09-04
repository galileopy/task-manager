// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Weekly review page (Elm.WeeklyReview) — a two-tab wizard: "Get Clear" (inbox
// count + aging inbox) and "Get Current" (stuck projects, aging waiting/someday,
// projects overdue for review). The tab switch is pure client-side state; the
// report comes from GET /api/v1/review/weekly (the decorated view model).
//
// The three aging lists render the shared catalog table, so an item can be
// processed where it is flagged — a row action here is the same write as on any
// other list page, and the report refetches after it. The project panels render
// the shared project table with one action, "Mark reviewed" (PATCH
// /api/v1/projects/:id markReviewedNow).
//
// Tabs render as `button.tab` (with `.active` on the current step). A freshly
// created active project with no lastReviewedAt is overdue for review; giving it
// a next action keeps it OUT of the stuck list, so it shows only under
// "Projects overdue for review".

import { test, expect } from '@playwright/test';
import { seed, resetStore, createProject, expectInList, byTitle } from '../helpers/store.mjs';
import { row, menuAction, projectRow, projectAction } from '../helpers/table.mjs';

const tab = (page, label) => page.locator('button.tab', { hasText: label });

async function reviewReport(request) {
  const res = await request.get('/api/v1/review/weekly');
  expect(res.ok()).toBeTruthy();
  return res.json();
}

async function overdueNames(request) {
  return (await reviewReport(request)).overdueProjects.map((p) => p.name);
}

// Every bucket ages immediately, so a just-seeded task lands in its aging list.
// resetStore restores the defaults after each test.
async function ageEverything(request) {
  const res = await request.patch('/api/v1/settings', {
    data: { inboxAgeThresholdDays: 0, waitingAgeThresholdDays: 0, somedayAgeThresholdDays: 0 },
  });
  expect(res.ok()).toBeTruthy();
}

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('the tabs switch client-side between Get Clear and Get Current', async ({ page }) => {
  await page.goto('/weekly-review.html');

  // Default step is Get Clear.
  await expect(tab(page, 'Get Clear')).toHaveClass(/active/);
  await expect(page.getByText('Inbox to process')).toBeVisible();

  // Switch to Get Current — its panels render.
  await tab(page, 'Get Current').click();
  await expect(tab(page, 'Get Current')).toHaveClass(/active/);
  await expect(page.getByText('Stuck projects')).toBeVisible();
  await expect(page.getByText('Projects overdue for review')).toBeVisible();

  // Switch back to Get Clear.
  await tab(page, 'Get Clear').click();
  await expect(tab(page, 'Get Clear')).toHaveClass(/active/);
  await expect(page.getByText('Inbox to process')).toBeVisible();
});

test('walking the flow shows the inbox count then the current-step panels', async ({
  page,
  request,
}) => {
  await seed.inbox(request, `weekly inbox ${Date.now()}`);

  await page.goto('/weekly-review.html');

  // Get Clear: the inbox-to-process tile reflects the one seeded inbox item.
  const inboxTile = page.locator('article', { hasText: 'Inbox to process' });
  await expect(inboxTile).toContainText('1');

  // Get Current: the review panels are reachable in one flow.
  await tab(page, 'Get Current').click();
  await expect(page.getByText('Stuck projects')).toBeVisible();
  await expect(page.getByText('Aging waiting')).toBeVisible();
  await expect(page.getByText('Projects overdue for review')).toBeVisible();
});

test('the aging inbox renders as table rows once the threshold is met', async ({
  page,
  request,
}) => {
  const title = `weekly aging ${Date.now()}`;
  await ageEverything(request);
  await seed.inbox(request, title);

  await page.goto('/weekly-review.html');
  await expect(row(page, title)).toBeVisible();
});

test('processing an aging item from the review moves it and drops it from the list', async ({
  page,
  request,
}) => {
  const title = `weekly process ${Date.now()}`;
  await ageEverything(request);
  await seed.inbox(request, title);

  await page.goto('/weekly-review.html');
  await expect(row(page, title)).toBeVisible();

  // Clarify it into the next bucket straight from the review's row menu.
  await menuAction(page, title, 'Next');

  // UI: the report refetches and the row leaves the aging inbox.
  await expect(row(page, title)).toHaveCount(0);
  // Store: the task is now a next action.
  await expectInList(request, 'next', byTitle(title));
});

test('completing an aging someday item from the review closes it', async ({ page, request }) => {
  const title = `weekly someday ${Date.now()}`;
  await ageEverything(request);
  await seed.someday(request, title);

  await page.goto('/weekly-review.html');
  await tab(page, 'Get Current').click();
  await expect(row(page, title)).toBeVisible();

  await menuAction(page, title, 'Done');

  // UI: the row leaves the aging someday panel.
  await expect(row(page, title)).toHaveCount(0);
  // Store: it is no longer pending in any list.
  await expect
    .poll(async () => (await reviewReport(request)).agingSomeday.map((t) => t.desc))
    .not.toContain(title);
});

test('Mark reviewed clears an overdue project and persists via the API', async ({
  page,
  request,
}) => {
  const stamp = Date.now();
  const project = `weekly-overdue-${stamp}`;
  await createProject(request, project, 'outcome');
  // A next action keeps the project off the stuck list, so it shows only under
  // "Projects overdue for review".
  await seed.projectTask(request, `next in ${project} ${stamp}`, project);

  // Precondition: the project is overdue for review.
  expect(await overdueNames(request)).toContain(project);

  await page.goto('/weekly-review.html');
  await tab(page, 'Get Current').click();

  await expect(projectRow(page, project)).toBeVisible();
  await projectAction(page, project, 'Mark reviewed');

  // UI: the row leaves the overdue panel after the report reloads.
  await expect(projectRow(page, project)).toHaveCount(0);
  // Store: the report no longer lists the project as overdue.
  await expect.poll(() => overdueNames(request)).not.toContain(project);
});
