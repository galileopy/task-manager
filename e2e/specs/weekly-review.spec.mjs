// Weekly review page (Elm.WeeklyReview) — a two-tab wizard: "Get Clear" (inbox
// count + aging inbox) and "Get Current" (stuck projects, aging waiting/someday,
// projects overdue for review). The tab switch is pure client-side state (the
// report is fetched once from GET /api/v1/reviews/weekly). "Mark reviewed" is a
// project action (PATCH /api/v1/projects/:id markReviewedNow).
//
// Tabs render as `button.tab` (with `.active` on the current step). A freshly
// created active project with no lastReviewedAt is overdue for review; giving it
// a next action keeps it OUT of the stuck list, so it shows only under
// "Projects overdue for review". Dual assertion for the write: the UI card
// leaves the overdue panel AND the report no longer lists it.

import { test, expect } from '@playwright/test';
import { seed, resetStore, createProject } from '../helpers/store.mjs';

const tab = (page, label) => page.locator('button.tab', { hasText: label });

async function overdueNames(request) {
  const res = await request.get('/api/v1/reviews/weekly');
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  return body.report.overdueProjects.map((p) => p.name);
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

  const card = page.locator('article.comment', { hasText: project });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Mark reviewed' }).click();

  // UI: the card leaves the overdue panel after the report reloads.
  await expect(page.locator('article.comment', { hasText: project })).toHaveCount(0);
  // Store: the report no longer lists the project as overdue.
  await expect.poll(() => overdueNames(request)).not.toContain(project);
});
