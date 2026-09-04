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
import { projectRow } from '../helpers/table.mjs';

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
