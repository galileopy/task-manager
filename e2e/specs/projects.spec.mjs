// Projects list page (Elm.Projects) — a new-project form plus one card per
// project (name, status pill, a "stuck" pill when the project is active with no
// next action, a next-action callout, and an "Open project" link).
//
// Cards render as `article.comment`; the name sits in `span.who`. Creating a
// project re-fetches the list in place (Created → fetchProjectsReload), so the
// new card must appear WITHOUT a manual page reload — this pins E3's post-create
// reload behavior. Dual assertion: the create test asserts the UI (card appears)
// AND the store (GET /api/v1/projects lists it).

import { test, expect } from '@playwright/test';
import { seed, resetStore, createProject } from '../helpers/store.mjs';

const card = (page, name) => page.locator('article.comment', { hasText: name });

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('the list shows one card per project with its status and stuck state', async ({
  page,
  request,
}) => {
  const stamp = Date.now();
  const withNext = `proj-with-next-${stamp}`;
  const stuck = `proj-stuck-${stamp}`;
  await createProject(request, withNext, 'has a next action');
  await createProject(request, stuck, 'no next action yet');
  // Give the first project a next action so it is NOT stuck; leave the second
  // active with none, so it renders the "stuck" pill.
  await seed.projectTask(request, `next in ${withNext} ${stamp}`, withNext);

  await page.goto('/projects.html');

  // Both project cards render, each showing its "active" status pill.
  await expect(card(page, withNext)).toBeVisible();
  await expect(card(page, stuck)).toBeVisible();
  await expect(card(page, withNext).locator('.pill', { hasText: 'active' })).toBeVisible();

  // Only the project with no next action carries the "stuck" pill.
  await expect(card(page, stuck).locator('.pill.warn', { hasText: 'stuck' })).toBeVisible();
  await expect(card(page, withNext).locator('.pill.warn', { hasText: 'stuck' })).toHaveCount(0);
});

test('creating a project adds its card without a manual reload', async ({ page, request }) => {
  const name = `proj-created-${Date.now()}`;

  await page.goto('/projects.html');
  // The card does not exist yet.
  await expect(card(page, name)).toHaveCount(0);

  await page.locator('#name').fill(name);
  await page.locator('#outcome').fill('created via the form');
  await page.getByRole('button', { name: 'Create project' }).click();

  // UI: the new card appears without any page.reload() (the page re-fetches).
  await expect(card(page, name)).toBeVisible();
  // Store: GET /api/v1/projects lists the new project.
  const res = await request.get('/api/v1/projects');
  expect(res.ok()).toBeTruthy();
  const projects = await res.json();
  expect(projects.some((p) => p.name === name)).toBeTruthy();
});
