// Project detail page (Elm.ProjectDetail) — a project settings form plus the
// project's linked task list (an embedded TaskList). The project id arrives as
// the `?project=<id>` flag (host page reads window.location.search); a project's
// id IS its name (the server slugs by name).
//
// Rows render as `article.comment` (non-compact TaskList): the title in
// `span.who`, primary actions Complete / Edit / Drop, and move actions
// → Next / → Waiting / → Someday. After any row write the page re-fetches the
// whole project (matching project.js's load()).
//
// Dual assertion: each row write asserts the UI (row state) AND the store (the
// task list GETs). A move keeps the task linked to the project, so the row stays
// but its status label changes — asserted alongside the store's someday list.

import { test, expect } from '@playwright/test';
import {
  seed,
  resetStore,
  createProject,
  expectInList,
  expectNotInList,
  byTitle,
} from '../helpers/store.mjs';

const row = (page, title) => page.locator('article.comment', { hasText: title });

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

test('row Complete completes the task', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `detail-done-${stamp}`;
  const title = `detail done task ${stamp}`;
  await createProject(request, project, 'outcome');
  await seed.projectTask(request, title, project);

  await page.goto(`/project.html?project=${project}`);
  await row(page, title).getByRole('button', { name: 'Complete' }).click();

  // UI: the completed task drops off the project's task list.
  await expect(row(page, title)).toHaveCount(0);
  // Store: it is gone from the pending set.
  await expectNotInList(request, 'all', byTitle(title));
});

test('row Drop deletes the task', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `detail-drop-${stamp}`;
  const title = `detail drop task ${stamp}`;
  await createProject(request, project, 'outcome');
  await seed.projectTask(request, title, project);

  await page.goto(`/project.html?project=${project}`);
  await row(page, title).getByRole('button', { name: 'Drop' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'all', byTitle(title));
});

test('row move → Someday re-buckets the task (still linked to the project)', async ({
  page,
  request,
}) => {
  const stamp = Date.now();
  const project = `detail-move-${stamp}`;
  const title = `detail move task ${stamp}`;
  await createProject(request, project, 'outcome');
  await seed.projectTask(request, title, project);

  await page.goto(`/project.html?project=${project}`);
  await row(page, title).getByRole('button', { name: '→ Someday' }).click();

  // UI: the task stays on the project page but now reads as someday.
  await expect(row(page, title)).toContainText('someday');
  // Store: it appears in the someday list and is gone from the next list.
  await expectInList(request, 'someday', byTitle(title));
  await expectNotInList(request, 'next', byTitle(title));
});
