// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// E6 regression tests — each pins one fixed bug so it can never silently
// return. Named after the behavior, not the commit, so a failure reads as a
// regression.
//
//  1. 1f14c97 — modal actions were swallowed by the backdrop click: a click
//     anywhere inside the modal content bubbled to the backdrop and closed it,
//     so the follow-up submit hit the modal-closed no-op and no PATCH fired.
//  2. 38fad49 — the dashboard tick form had no submit button and relied on
//     Enter, which Chromium's date input swallows, so no POST /tick fired.
//  3. 0a06d20 — the projects "Open project" link used ?id= but ProjectDetail
//     parses ?project=, landing on "Missing project id."
//  4. resetStore swept only pending and tickler tasks, so a test that closed
//     a task left it on the Done page, the card chain and the flow board's
//     merged column for every later test.

import { test, expect } from '@playwright/test';
import {
  seed,
  resetStore,
  createProject,
  expectInList,
  byTitle,
} from '../helpers/store.mjs';
import { projectRow } from '../helpers/table.mjs';

const TICK_DATE = '2027-06-01';

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('modal survives inner clicks', async ({ page, request }) => {
  const title = `regression modal ${Date.now()}`;
  await seed.inbox(request, title);

  await page.goto('/inbox.html');
  await page.locator('article.comment', { hasText: title }).getByRole('button', { name: 'Clarify' }).click();

  const modal = page.locator('.modal-backdrop');
  const content = modal.locator('> div');
  const saveBtn = page.getByRole('button', { name: 'Save clarification' });
  await expect(saveBtn).toBeVisible();

  // Click several places INSIDE the modal content: the header, a field label,
  // an input, and the content container's own padding. Before the fix each of
  // these bubbled to the backdrop and closed the modal.
  await modal.locator('header').click();
  await expect(saveBtn).toBeVisible();
  await modal.getByText('Notes', { exact: true }).click();
  await expect(saveBtn).toBeVisible();
  await modal.locator('#notes').click();
  await expect(saveBtn).toBeVisible();
  await content.click({ position: { x: 5, y: 5 } });
  await expect(saveBtn).toBeVisible();

  // The write still lands: submit and confirm the task left the inbox for ready.
  await saveBtn.click();
  await expect(page.locator('article.comment', { hasText: title })).toHaveCount(0);
  await expectInList(request, 'next', byTitle(title));
});

test('dashboard tick form is submittable', async ({ page, request }) => {
  const title = `regression tick ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/dashboard.html');
  const taskRow = page.locator('tr', { hasText: title });
  await expect(taskRow).toBeVisible();

  // Open the row actions popover, then the inline tick form, fill the date,
  // submit via the visible "set" button (NOT Enter — Chromium's date input
  // swallows it).
  await taskRow.locator('button.menu-toggle').click();
  await taskRow.locator('button.tick-toggle').click();
  await taskRow.locator('input.tick-input').fill(TICK_DATE);
  await taskRow.locator('button.tick-set').click();

  // The write reloads the dashboard and the ticked task leaves the `next` view.
  await expect(taskRow).toHaveCount(0);
  // Store: the task now sits in the tickler.
  await expectInList(request, 'tickler', byTitle(title));
});

test('projects Open-project link carries ?project=', async ({ page, request }) => {
  // Arrange
  const projectName = `proj-open-${Date.now()}`;
  const taskTitle = `regression project task ${Date.now()}`;
  await createProject(request, projectName, 'do the thing');
  await seed.projectTask(request, taskTitle, projectName);

  // Act
  await page.goto('/projects.html');
  const projRow = projectRow(page, projectName);
  await expect(projRow).toBeVisible();
  await projRow.getByRole('button', { name: `Actions for ${projectName}` }).click();
  await projRow.getByRole('link', { name: 'Open project' }).click();

  // Assert: the link carries ?project= and the detail page loads that
  // project's tasks (no "Missing project id." banner).
  await page.waitForURL(/project=/);
  expect(page.url()).toContain('project=');
  await expect(page.locator('h1.js-project-name')).toHaveText(projectName);
  await expect(page.getByText('Missing project id.')).toHaveCount(0);
  await expect(page.getByText(taskTitle)).toBeVisible();
});

test('resetStore leaves no completed task behind', async ({ request }) => {
  // Arrange
  const t = await seed.next(request, `regression completed ${Date.now()}`);
  const res = await request.post(`/api/v1/tasks/${t.id}/complete`);
  expect(res.ok()).toBeTruthy();

  // Act
  await resetStore(request);

  // Assert
  const done = await (await request.get('/api/v1/done?days=0')).json();
  expect(done.total).toBe(0);
});
