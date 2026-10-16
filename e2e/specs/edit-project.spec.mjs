// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The new-project form in edit mode (`/new-project.html?project=<id>`): save,
// rename, archive and restore an existing project.
//
// Projects live in the sidecar, which resetStore does not clear, so every spec
// names its projects with a stamp and asserts on those rows only.

import { test, expect } from '@playwright/test';
import { seed, resetStore, createProject, getProject, getTask } from '../helpers/store.mjs';
import { gridRow } from '../helpers/table.mjs';

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

const editUrl = (id) => `/new-project.html?project=${encodeURIComponent(id)}`;

const saveButton = (page) => page.getByRole('button', { name: 'Save changes' });

const nameField = (page) => page.locator('#np-name');

const segment = (page, label) =>
  page.getByRole('group', { name: 'Status' }).getByRole('button', { name: new RegExp(`^${label}`) });

const archivedRow = (page, name) => page.locator('table.archived-table tr', { hasText: name });

async function listLive(request) {
  return (await request.get('/api/v1/projects')).json();
}

async function listArchived(request) {
  return (await request.get('/api/v1/projects/archived')).json();
}

test('opening a subproject for edit splits its name and drops the first-next-action field', async ({ page, request }) => {
  const parent = `ep-parent-${Date.now()}`;
  const child = `${parent}.leaf`;
  await createProject(request, parent, 'the parent');
  await createProject(request, child, 'the child');

  await page.goto(editUrl(child));

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Edit project');
  await expect(nameField(page)).toHaveValue('leaf');
  await expect(page.getByLabel('Parent project')).toHaveValue(parent);
  await expect(page.locator('#np-outcome')).toHaveValue('the child');
  await expect(page.locator('#np-next')).toHaveCount(0);
  await expect(saveButton(page)).toBeDisabled();
});

test('Edit project from the row menu saves a new outcome and status', async ({ page, request }) => {
  // Arrange
  const name = `ep-edit-${Date.now()}`;
  await createProject(request, name, 'the old outcome');
  await page.goto('/projects.html');
  await page.getByRole('button', { name: `Actions for ${name}` }).click();
  await gridRow(page, name).getByRole('link', { name: 'Edit project' }).click();
  const saved = page.getByRole('region', { name: 'Project saved' });

  // Act
  await page.locator('#np-outcome').fill('the new outcome');
  await page.getByRole('button', { name: 'On hold' }).click();
  await saveButton(page).click();
  await saved.waitFor();
  await saved.getByRole('link', { name: 'Back to projects' }).click();
  await segment(page, 'On hold').click();
  const project = await getProject(request, name);

  // Assert (UI)
  await expect(gridRow(page, name)).toContainText('the new outcome');
  await expect(gridRow(page, name)).toContainText('On hold');

  // Assert (store)
  expect(project).toMatchObject({ outcome: 'the new outcome', status: 'on_hold' });
});

test('renaming a project moves its subproject and its tasks with it', async ({ page, request }) => {
  // Arrange
  const stamp = Date.now();
  const from = `ep-from-${stamp}`;
  const to = `ep-to-${stamp}`;
  await createProject(request, from, 'the parent');
  await createProject(request, `${from}.sub`, 'the child');
  const task = await seed.projectTask(request, `work in ${from}`, from);
  await page.goto(editUrl(from));

  // Act
  await nameField(page).fill(to);
  await saveButton(page).click();
  await page.getByRole('region', { name: 'Project saved' }).waitFor();
  const moved = await getTask(request, task.id);
  const live = (await listLive(request)).map((p) => p.id);

  // Assert (UI)
  await expect(page.getByRole('region', { name: 'Project saved' })).toContainText(`Saved ${to}`);

  // Assert (store)
  expect(moved.projectId).toBe(to);
  expect(live).toEqual(expect.arrayContaining([to, `${to}.sub`]));
  expect(live).not.toContain(from);
  expect(live).not.toContain(`${from}.sub`);
});

test('a name another project holds cannot be saved', async ({ page, request }) => {
  const stamp = Date.now();
  const mine = `ep-mine-${stamp}`;
  const theirs = `ep-theirs-${stamp}`;
  await createProject(request, mine, 'mine');
  await createProject(request, theirs, 'theirs');
  await page.goto(editUrl(mine));

  await nameField(page).fill(theirs);

  await expect(page.getByText(`${theirs} already exists.`)).toBeVisible();
  await expect(saveButton(page)).toBeDisabled();
});

test('an on-hold project with no tasks archives from the edit page and restores', async ({ page, request }) => {
  // Arrange
  const name = `ep-shelf-${Date.now()}`;
  const res = await request.post('/api/v1/projects', { data: { name, status: 'on_hold' } });
  expect(res.ok()).toBeTruthy();
  await page.goto(editUrl(name));

  // Act (archive)
  await page.getByRole('button', { name: 'Archive project' }).click();
  await page.getByRole('button', { name: 'Yes, archive' }).click();
  await page.waitForURL(/\/projects\.html\?status=archived$/);
  const archived = await listArchived(request);
  const live = (await listLive(request)).map((p) => p.id);

  // Assert (archive: UI + store)
  await expect(segment(page, 'Archived')).toHaveAttribute('aria-pressed', 'true');
  await expect(archivedRow(page, name)).toContainText('0 archived items');
  expect(archived).toContainEqual({ project: name, count: 0 });
  expect(live).not.toContain(name);

  // Act (restore)
  await page.goto(editUrl(name));
  await page.getByRole('button', { name: 'Restore project' }).click();
  await expect(page.getByText(`Restored ${name}.`)).toBeVisible();

  // Assert (restore: UI + store)
  await expect(page.getByRole('button', { name: 'Archive project' })).toBeVisible();
  expect((await listArchived(request)).map((a) => a.project)).not.toContain(name);
  expect((await listLive(request)).map((p) => p.id)).toContain(name);
});

test('Keep it backs out of the archive without writing', async ({ page, request }) => {
  const name = `ep-keep-${Date.now()}`;
  await createProject(request, name, 'kept');
  await page.goto(editUrl(name));

  await page.getByRole('button', { name: 'Archive project' }).click();
  await page.getByRole('button', { name: 'Keep it' }).click();

  await expect(page.getByRole('button', { name: 'Archive project' })).toBeVisible();
  expect((await listArchived(request)).map((a) => a.project)).not.toContain(name);
});

test('the edit page does not scroll sideways at 390px', async ({ page, request }) => {
  const parent = `ep-a-parent-project-name-that-runs-wider-than-a-phone-${Date.now()}`;
  const child = `${parent}.and-a-subproject-name-that-runs-wider-still`;
  await createProject(request, parent, 'the parent');
  await createProject(request, child, 'an outcome that also runs longer than a phone screen is wide');
  await page.setViewportSize({ width: 390, height: 900 });

  await page.goto(editUrl(child));
  await page.getByRole('button', { name: 'Archive project' }).click();
  await page.getByRole('button', { name: 'Yes, archive' }).waitFor();
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);

  expect(scrollWidth).toBeLessThanOrEqual(390);
});
