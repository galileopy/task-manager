// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Projects list page (Elm.Projects) — a new-project form over the shared
// ProjectTable (name + status/stuck pills, outcome, next action, an actions
// cell whose one item here is "Open project").
//
// Rows render as `tr` inside `table.project-table`; the name sits in `.desc`.
// Creating a project re-fetches the list in place (Created → fetchProjectsReload),
// so the new row must appear WITHOUT a manual page reload. Dual assertion: the
// create test asserts the UI (row appears) AND the store (GET /api/v1/projects
// lists it).

import { test, expect } from '@playwright/test';
import { seed, resetStore, createProject } from '../helpers/store.mjs';
import { projectRow, projectAction } from '../helpers/table.mjs';

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('the table shows one row per project with its status and stuck state', async ({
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

  // Both project rows render, each showing its "active" status pill.
  await expect(projectRow(page, withNext)).toBeVisible();
  await expect(projectRow(page, stuck)).toBeVisible();
  await expect(projectRow(page, withNext).locator('.pill', { hasText: 'active' })).toBeVisible();

  // Only the project with no next action carries the "stuck" pill.
  await expect(projectRow(page, stuck).locator('.pill.warn', { hasText: 'stuck' })).toBeVisible();
  await expect(projectRow(page, withNext).locator('.pill.warn', { hasText: 'stuck' })).toHaveCount(
    0,
  );

  // The next action shows in its own cell, and the row links to the project page.
  await expect(projectRow(page, withNext)).toContainText(`next in ${withNext}`);
  await expect(
    projectRow(page, withNext).getByRole('link', { name: 'Open project' }),
  ).toHaveAttribute('href', `/project.html?project=${withNext}`);
});

test('creating a project adds its row without a manual reload', async ({ page, request }) => {
  const name = `proj-created-${Date.now()}`;

  await page.goto('/projects.html');
  // The row does not exist yet.
  await expect(projectRow(page, name)).toHaveCount(0);

  await page.locator('#name').fill(name);
  await page.locator('#outcome').fill('created via the form');
  await page.getByRole('button', { name: 'Create project' }).click();

  // UI: the new row appears without any page.reload() (the page re-fetches).
  await expect(projectRow(page, name)).toBeVisible();
  // Store: GET /api/v1/projects lists the new project.
  const res = await request.get('/api/v1/projects');
  expect(res.ok()).toBeTruthy();
  const projects = await res.json();
  expect(projects.some((p) => p.name === name)).toBeTruthy();
});

test('the toolbar search narrows the table to one project', async ({ page, request }) => {
  const stamp = Date.now();
  const kept = `proj-keeper-${stamp}`;
  const other = `proj-other-${stamp}`;
  await createProject(request, kept, 'the searched outcome');
  await createProject(request, other, 'something else entirely');

  await page.goto('/projects.html');
  await expect(projectRow(page, kept)).toBeVisible();
  await expect(projectRow(page, other)).toBeVisible();

  // Search matches the name…
  await page.getByPlaceholder('name or outcome…').fill('keeper');
  await expect(projectRow(page, kept)).toBeVisible();
  await expect(projectRow(page, other)).toHaveCount(0);

  // …and the outcome, which is the other half of the haystack.
  await page.getByPlaceholder('name or outcome…').fill('entirely');
  await expect(projectRow(page, other)).toBeVisible();
  await expect(projectRow(page, kept)).toHaveCount(0);

  // Reset puts both back.
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(projectRow(page, kept)).toBeVisible();
  await expect(projectRow(page, other)).toBeVisible();
});

test('the status filter keeps only projects in the selected status', async ({ page, request }) => {
  const stamp = Date.now();
  const active = `proj-active-${stamp}`;
  const parked = `proj-parked-${stamp}`;
  await createProject(request, active, 'still going');
  await createProject(request, parked, 'on hold');
  const res = await request.patch(`/api/v1/projects/${parked}`, { data: { status: 'someday' } });
  expect(res.ok()).toBeTruthy();

  await page.goto('/projects.html');
  await expect(projectRow(page, active)).toBeVisible();
  await expect(projectRow(page, parked)).toBeVisible();

  // The status dropdown, named by the "All statuses" option it opens on (the
  // "Stuck first" sort menu also has a label containing "status").
  await page.locator('select', { has: page.locator('option', { hasText: 'All statuses' }) })
    .selectOption('someday');
  await expect(projectRow(page, parked)).toBeVisible();
  await expect(projectRow(page, active)).toHaveCount(0);
});

// Archive is two clicks (Archive project → Confirm archive), then the project
// leaves the live table for the collapsed Archived section; Restore brings it
// back. A dotted name pins the URL-encoded `:id`. The test ends restored, which
// matters: resetStore enumerates tasks through the read API, and an archived
// task is hidden from it, so one left archived would outlive the reset.
test('archiving a project moves it under Archived, and Restore brings it back', async ({
  page,
  request,
}) => {
  // Arrange
  const stamp = Date.now();
  const name = `proj-archive.share-${stamp}`;
  const kept = `proj-kept-${stamp}`;
  await createProject(request, name, 'to be archived');
  await createProject(request, kept, 'stays live');
  await seed.projectTask(request, `work in ${name}`, name);
  await seed.projectTask(request, `work in ${kept}`, kept);
  const archived = page.locator('details.archived-projects');
  await page.goto('/projects.html');
  await expect(projectRow(page, name)).toBeVisible();
  await expect(archived).toHaveCount(0);

  // Act: the first click only asks; Cancel backs out.
  await projectAction(page, name, 'Archive project');
  await projectAction(page, name, 'Cancel');
  await expect(projectRow(page, name).getByRole('button', { name: 'Confirm archive' })).toHaveCount(0);
  await projectAction(page, name, 'Archive project');
  await projectAction(page, name, 'Confirm archive');

  // Assert (UI): the row left the live table, the sibling stayed, and the
  // project sits in the Archived section once it is opened.
  await expect(projectRow(page, name)).toHaveCount(0);
  await expect(projectRow(page, kept)).toBeVisible();
  await archived.locator('summary').click();
  const archivedRow = archived.locator('tr', { hasText: name });
  await expect(archivedRow).toBeVisible();
  await expect(archivedRow).toContainText('1 archived item');

  // Assert (store): live list leaves it out, archived list holds it.
  let live = await (await request.get('/api/v1/projects')).json();
  expect(live.some((p) => p.id === name)).toBeFalsy();
  const held = await (await request.get('/api/v1/projects/archived')).json();
  expect(held).toEqual([{ project: name, count: 1 }]);

  // Act: restore.
  await archivedRow.getByRole('button', { name: 'Restore' }).click();

  // Assert (UI): back in the live table; the empty Archived section is gone.
  await expect(projectRow(page, name)).toBeVisible();
  await expect(archived).toHaveCount(0);

  // Assert (store): live again, nothing archived.
  live = await (await request.get('/api/v1/projects')).json();
  expect(live.some((p) => p.id === name)).toBeTruthy();
  expect(await (await request.get('/api/v1/projects/archived')).json()).toEqual([]);
});
