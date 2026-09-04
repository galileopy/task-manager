// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Project detail page (Elm.ProjectDetail) — a project settings form plus the
// project's linked tasks, rendered as the shared catalog table. The project id
// arrives as the `?project=<id>` flag (host page reads window.location.search);
// a project's id IS its name (the server slugs by name).
//
// Rows come from `GET /api/v1/project/:id`, decorated for the table and each
// carrying its raw `record` (what the edit modal writes). Rows are `tr` in
// `table.task-table`; row actions live behind the per-row "⋯" popover, where
// "Edit…" (button.edit-toggle) is this page's own extra item. After any row
// write the page re-fetches the whole project (matching project.js's load()).
//
// Dual assertion: each row write asserts the UI (row state) AND the store (the
// task list GETs). A move keeps the task linked to the project, so the row stays
// but its state pill changes — asserted alongside the store's someday list.

import { test, expect } from '@playwright/test';
import {
  seed,
  resetStore,
  createProject,
  expectInList,
  expectNotInList,
  byTitle,
} from '../helpers/store.mjs';
import { row, menuAction, openRowForm } from '../helpers/table.mjs';

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('?project= loads that project name and only its tasks', async ({ page, request }) => {
  const stamp = Date.now();
  const projectA = `detail-a-${stamp}`;
  const projectB = `detail-b-${stamp}`;
  const taskA = `task in A ${stamp}`;
  const taskB = `task in B ${stamp}`;
  await createProject(request, projectA, 'outcome A');
  await createProject(request, projectB, 'outcome B');
  await seed.projectTask(request, taskA, projectA);
  await seed.projectTask(request, taskB, projectB);

  await page.goto(`/project.html?project=${projectA}`);

  await expect(page.locator('h1.js-project-name')).toHaveText(projectA);
  await expect(row(page, taskA)).toBeVisible();
  await expect(row(page, taskB)).toHaveCount(0);
  await expect(page.getByText('Missing project id.')).toHaveCount(0);
});

test('Done completes the task', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `detail-done-${stamp}`;
  const title = `detail done task ${stamp}`;
  await createProject(request, project, 'outcome');
  await seed.projectTask(request, title, project);

  await page.goto(`/project.html?project=${project}`);
  await menuAction(page, title, 'Done');

  // UI: the completed task drops off the project's task list.
  await expect(row(page, title)).toHaveCount(0);
  // Store: it is gone from the pending set.
  await expectNotInList(request, 'all', byTitle(title));
});

test('Drop deletes the task', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `detail-drop-${stamp}`;
  const title = `detail drop task ${stamp}`;
  await createProject(request, project, 'outcome');
  await seed.projectTask(request, title, project);

  await page.goto(`/project.html?project=${project}`);
  await menuAction(page, title, 'Drop');

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'all', byTitle(title));
});

test('Someday re-buckets the task (still linked to the project)', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `detail-move-${stamp}`;
  const title = `detail move task ${stamp}`;
  await createProject(request, project, 'outcome');
  await seed.projectTask(request, title, project);

  await page.goto(`/project.html?project=${project}`);
  await menuAction(page, title, 'Someday');

  // UI: the task stays on the project page but now reads as someday.
  await expect(row(page, title)).toContainText('someday');
  // Store: it appears in the someday list and is gone from the next list.
  await expectInList(request, 'someday', byTitle(title));
  await expectNotInList(request, 'next', byTitle(title));
});

test('Edit… opens the modal seeded from the task record, and Save persists', async ({
  page,
  request,
}) => {
  // Arrange
  const stamp = Date.now();
  const project = `detail-edit-${stamp}`;
  const title = `detail edit task ${stamp}`;
  const note = `detail edited note ${stamp}`;
  await createProject(request, project, 'outcome');
  await seed.projectTask(request, title, project);

  // Act
  await page.goto(`/project.html?project=${project}`);
  await openRowForm(page, title, 'edit-toggle');
  const modal = page.locator('.modal-backdrop');
  await expect(modal.locator('#title')).toHaveValue(title);
  await modal.locator('#editNotes').fill(note);
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  // Assert
  await expect(row(page, title).locator('.body-note')).toContainText(note);
  await expectInList(request, 'next', (t) => t.title === title && t.notes === note);
});

// The modal sends every field on Save, and the "Waiting on" input is only
// hidden — not emptied — when the status leaves waiting. The form must not turn
// that into a write that names a blocker on a non-waiting task (the server
// rejects the contradiction); leaving the bucket clears the blocker.
test('Edit… moving a waiting task to Next clears its blocker', async ({ page, request }) => {
  // Arrange
  const stamp = Date.now();
  const project = `detail-unblock-${stamp}`;
  const title = `detail unblock task ${stamp}`;
  await createProject(request, project, 'outcome');
  await seed.projectWaiting(request, title, project, 'Legal');

  // Act
  await page.goto(`/project.html?project=${project}`);
  await openRowForm(page, title, 'edit-toggle');
  const modal = page.locator('.modal-backdrop');
  await expect(modal.locator('#editWaitingOn')).toHaveValue('Legal');
  await modal.locator('select').first().selectOption('next');
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  // Assert
  await expect(modal).toBeHidden();
  await expect(row(page, title)).toBeVisible();
  await expectInList(request, 'next', (t) => t.title === title && !t.waitingOn);
});

test('the project settings form saves the outcome', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `detail-settings-${stamp}`;
  await createProject(request, project, 'outcome');

  await page.goto(`/project.html?project=${project}`);
  await page.locator('#project-outcome').fill(`new outcome ${stamp}`);
  await page.getByRole('button', { name: 'Save project' }).click();

  await expect
    .poll(async () => {
      const list = await (await request.get('/api/v1/projects')).json();
      return list.find((p) => p.id === project)?.outcome;
    })
    .toBe(`new outcome ${stamp}`);
});
