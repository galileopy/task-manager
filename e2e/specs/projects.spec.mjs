// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Projects page (Elm.Projects).
//
// Projects live in the sidecar, which resetStore does not clear, so every spec
// names its projects with a stamp and asserts on those rows only, never on a total.

import { test, expect } from '@playwright/test';
import { seed, resetStore, createProject } from '../helpers/store.mjs';
import { gridRow, PROJECT_GRID_SELECTOR } from '../helpers/table.mjs';

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

const columnsButton = (page) => page.getByRole('button', { name: /^Columns/ });

const stuckStat = (page) => page.getByRole('button', { name: /^Stuck/ });

const searchBox = (page) => page.getByPlaceholder('Name, outcome, next action');

// A status filter button, named by its label and then its count.
const segment = (page, label) =>
  page.getByRole('group', { name: 'Status' }).getByRole('button', { name: new RegExp(`^${label}`) });

const sortHeader = (page, label) =>
  page.locator(`${PROJECT_GRID_SELECTOR} thead`).getByRole('button', { name: new RegExp(`^${label}`) });

const archivedRow = (page, name) => page.locator('table.archived-table tr', { hasText: name });

const listGridOrder = (page) =>
  page.locator(`${PROJECT_GRID_SELECTOR} tbody tr`).evaluateAll((rows) => rows.map((r) => r.dataset.project));

async function archiveProject(request, name) {
  const res = await request.post(`/api/v1/projects/${name}/archive`);
  if (!res.ok()) throw new Error(`archive ${name} -> ${res.status()}`);
}

async function holdProject(request, name) {
  const res = await request.patch(`/api/v1/projects/${name}`, { data: { status: 'on_hold' } });
  if (!res.ok()) throw new Error(`hold ${name} -> ${res.status()}`);
}

async function listArchived(request) {
  return (await request.get('/api/v1/projects/archived')).json();
}

async function createTree(request) {
  const parent = `proj-tree-${Date.now()}`;
  const child = `${parent}.sub`;
  await createProject(request, parent, 'the parent');
  await createProject(request, child, 'the child');
  return { parent, child };
}

test('a subproject nests under its parent, showing its own name with its path beneath', async ({ page, request }) => {
  const { child } = await createTree(request);

  await page.goto('/projects.html');

  await expect(gridRow(page, child)).toHaveClass(/is-child/);
  await expect(gridRow(page, child).locator('a.desc')).toHaveText('sub');
  await expect(gridRow(page, child).locator('.tree-path')).toHaveText(child);
});

test('collapsing a parent hides its subprojects', async ({ page, request }) => {
  const { parent, child } = await createTree(request);
  await page.goto('/projects.html');

  await page.getByRole('button', { name: `Collapse ${parent}` }).click();

  await expect(gridRow(page, child)).toHaveCount(0);
});

test('expanding a collapsed parent shows its subprojects again', async ({ page, request }) => {
  const { parent, child } = await createTree(request);
  await page.goto('/projects.html');
  await page.getByRole('button', { name: `Collapse ${parent}` }).click();

  await page.getByRole('button', { name: `Expand ${parent}` }).click();

  await expect(gridRow(page, child)).toHaveClass(/is-child/);
});

test('the flat list shows a subproject as a top-level row named in full', async ({ page, request }) => {
  const { child } = await createTree(request);
  await page.goto('/projects.html');

  await page.getByRole('button', { name: 'Show flat list' }).click();

  await expect(gridRow(page, child)).not.toHaveClass(/is-child/);
  await expect(gridRow(page, child).locator('a.desc')).toHaveText(child);
});

test('a row shows its status, and links its name to the project page', async ({ page, request }) => {
  const name = `proj-row-${Date.now()}`;
  await createProject(request, name, 'an outcome');

  await page.goto('/projects.html');

  await expect(gridRow(page, name).locator('.status-pill')).toHaveText('Active');
  await expect(gridRow(page, name)).toContainText('an outcome');
  await expect(gridRow(page, name).locator('a.desc')).toHaveAttribute('href', `/project.html?project=${name}`);
});

test('the Stuck stat narrows the grid to active projects with no next action', async ({ page, request }) => {
  // Arrange
  const stamp = Date.now();
  const moving = `proj-moving-${stamp}`;
  const stuck = `proj-stuck-${stamp}`;
  await createProject(request, moving, 'has a next action');
  await createProject(request, stuck, 'no next action yet');
  await seed.projectTask(request, `next in ${moving}`, moving);
  await page.goto('/projects.html');
  await gridRow(page, moving).waitFor();

  // Act
  await stuckStat(page).click();

  // Assert
  await expect(gridRow(page, stuck)).toBeVisible();
  await expect(gridRow(page, moving)).toHaveCount(0);
});

test('a second click on the Stuck stat lifts its filter', async ({ page, request }) => {
  // Arrange
  const moving = `proj-moving-${Date.now()}`;
  await createProject(request, moving, 'has a next action');
  await seed.projectTask(request, `next in ${moving}`, moving);
  await page.goto('/projects.html');
  await stuckStat(page).click();
  await gridRow(page, moving).waitFor({ state: 'detached' });

  // Act
  await stuckStat(page).click();

  // Assert
  await expect(gridRow(page, moving)).toBeVisible();
});

test('the status filter lists active projects by default', async ({ page, request }) => {
  const stamp = Date.now();
  const active = `proj-active-${stamp}`;
  const parked = `proj-parked-${stamp}`;
  await createProject(request, active, 'still going');
  await createProject(request, parked, 'on hold');
  await holdProject(request, parked);

  await page.goto('/projects.html');

  await expect(gridRow(page, active)).toBeVisible();
  await expect(gridRow(page, parked)).toHaveCount(0);
});

for (const { label, shown, hidden } of [
  { label: 'On hold', shown: ['parked'], hidden: ['active'] },
  { label: 'All', shown: ['parked', 'active'], hidden: [] },
]) {
  test(`the ${label} status filter lists ${shown.join(' and ')} projects`, async ({ page, request }) => {
    // Arrange
    const stamp = Date.now();
    const names = { active: `proj-active-${stamp}`, parked: `proj-parked-${stamp}` };
    await createProject(request, names.active, 'still going');
    await createProject(request, names.parked, 'on hold');
    await holdProject(request, names.parked);
    await page.goto('/projects.html');

    // Act
    await segment(page, label).click();

    // Assert
    for (const key of shown) await expect(gridRow(page, names[key])).toBeVisible();
    for (const key of hidden) await expect(gridRow(page, names[key])).toHaveCount(0);
  });
}

for (const { field, query, shown, hidden } of [
  { field: 'name', query: 'keeper', shown: 'kept', hidden: 'other' },
  { field: 'outcome', query: 'searched outcome', shown: 'kept', hidden: 'other' },
  { field: 'next action', query: 'polish the widget', shown: 'other', hidden: 'kept' },
]) {
  test(`search matches the ${field}`, async ({ page, request }) => {
    // Arrange
    const stamp = Date.now();
    const names = { kept: `proj-keeper-${stamp}`, other: `proj-other-${stamp}` };
    await createProject(request, names.kept, 'the searched outcome');
    await createProject(request, names.other, 'something else entirely');
    await seed.projectTask(request, 'polish the widget', names.other);
    await page.goto('/projects.html');

    // Act
    await searchBox(page).fill(query);

    // Assert
    await expect(gridRow(page, names[shown])).toBeVisible();
    await expect(gridRow(page, names[hidden])).toHaveCount(0);
  });
}

test('the Columns menu adds the next action and open-work columns', async ({ page, request }) => {
  // Arrange
  const name = `proj-cols-${Date.now()}`;
  await createProject(request, name, 'an outcome');
  await seed.projectTask(request, `next in ${name}`, name);
  await page.goto('/projects.html');

  // Act
  await columnsButton(page).click();
  await page.getByLabel('Next action', { exact: true }).check();
  await page.getByLabel('Open', { exact: true }).check();

  // Assert
  await expect(gridRow(page, name)).toContainText(`next in ${name}`);
  await expect(gridRow(page, name).locator('.c-open')).toContainText('1');
});

test('Reset to default drops the added columns', async ({ page, request }) => {
  // Arrange
  const name = `proj-cols-${Date.now()}`;
  await createProject(request, name, 'an outcome');
  await seed.projectTask(request, `next in ${name}`, name);
  await page.goto('/projects.html');
  await columnsButton(page).click();
  await page.getByLabel('Next action', { exact: true }).check();

  // Act
  await page.getByRole('button', { name: 'Reset to default' }).click();

  // Assert
  await expect(gridRow(page, name)).not.toContainText(`next in ${name}`);
});

// One test, not two: the reversed order is also the unsorted one, so only the
// sequence (sorted, then reversed) shows the second click did anything.
test('a column header sorts the grid, and a second click reverses it', async ({ page, request }) => {
  // Arrange: the busier project sorts first by open work.
  const stamp = Date.now();
  const quiet = `proj-a-quiet-${stamp}`;
  const busy = `proj-b-busy-${stamp}`;
  await createProject(request, quiet, 'one task');
  await createProject(request, busy, 'two tasks');
  await seed.projectTask(request, `one ${stamp}`, quiet);
  await seed.projectTask(request, `two ${stamp}`, busy);
  await seed.projectTask(request, `three ${stamp}`, busy);
  await page.goto('/projects.html');
  await searchBox(page).fill(String(stamp));
  await columnsButton(page).click();
  await page.getByLabel('Open', { exact: true }).check();
  await page.keyboard.press('Escape');

  // Act / Assert
  await sortHeader(page, 'Open').click();
  await expect.poll(() => listGridOrder(page)).toEqual([busy, quiet]);
  await sortHeader(page, 'Open').click();
  await expect.poll(() => listGridOrder(page)).toEqual([quiet, busy]);
});

test('the archive icon archives a project in one click', async ({ page, request }) => {
  // Arrange
  const name = `proj-archive.share-${Date.now()}`;
  await createProject(request, name, 'to be archived');
  await seed.projectTask(request, `work in ${name}`, name);
  await page.goto('/projects.html');

  // Act
  await page.getByRole('button', { name: `Archive ${name}` }).click();
  await page.getByRole('status').waitFor();
  const archived = await listArchived(request);

  // Assert
  await expect(gridRow(page, name)).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText(`Archived ${name}`);
  expect(archived).toEqual([{ project: name, count: 1 }]);
});

test('Undo on the archive banner brings the project back', async ({ page, request }) => {
  // Arrange
  const name = `proj-archive.share-${Date.now()}`;
  await createProject(request, name, 'to be archived');
  await seed.projectTask(request, `work in ${name}`, name);
  await page.goto('/projects.html');
  await page.getByRole('button', { name: `Archive ${name}` }).click();

  // Act
  await page.getByRole('button', { name: 'Undo' }).click();
  await gridRow(page, name).waitFor();
  const archived = await listArchived(request);

  // Assert
  await expect(gridRow(page, name)).toBeVisible();
  expect(archived).toEqual([]);
});

test('the Archived filter lists archived projects with their item count', async ({ page, request }) => {
  const name = `proj-shelved-${Date.now()}`;
  await createProject(request, name, 'shelved');
  await seed.projectTask(request, `work in ${name}`, name);
  await archiveProject(request, name);
  await page.goto('/projects.html');

  await segment(page, 'Archived').click();

  await expect(archivedRow(page, name)).toContainText('1 archived item');
});

test('Restore on an archived row brings the project back to the grid', async ({ page, request }) => {
  // Arrange
  const name = `proj-shelved-${Date.now()}`;
  await createProject(request, name, 'shelved');
  await seed.projectTask(request, `work in ${name}`, name);
  await archiveProject(request, name);
  await page.goto('/projects.html');
  await segment(page, 'Archived').click();

  // Act
  await archivedRow(page, name).getByRole('button', { name: `Restore ${name}` }).click();
  await archivedRow(page, name).waitFor({ state: 'detached' });
  await segment(page, 'Active').click();
  const archived = await listArchived(request);

  // Assert
  await expect(gridRow(page, name)).toBeVisible();
  expect(archived).toEqual([]);
});

test('the row menu opens the project page', async ({ page, request }) => {
  const name = `proj-menu-${Date.now()}`;
  await createProject(request, name, 'an outcome');
  await page.goto('/projects.html');

  await page.getByRole('button', { name: `Actions for ${name}` }).click();

  await expect(gridRow(page, name).getByRole('link', { name: 'Open project' })).toHaveAttribute(
    'href',
    `/project.html?project=${name}`,
  );
});

test('the archive icon archives a project that has no tasks', async ({ page, request }) => {
  // Arrange
  const name = `proj-empty-${Date.now()}`;
  await createProject(request, name, 'nothing filed yet');
  await page.goto('/projects.html');

  // Act
  await page.getByRole('button', { name: `Archive ${name}` }).click();
  await page.getByRole('status').waitFor();
  const archived = await listArchived(request);

  // Assert
  await expect(page.getByRole('status')).toContainText(`Archived ${name}.`);
  await expect(gridRow(page, name)).toHaveCount(0);
  expect(archived).toEqual([{ project: name, count: 0 }]);
});

test('?status=archived opens on the Archived filter', async ({ page, request }) => {
  const name = `proj-shelved-${Date.now()}`;
  await createProject(request, name, 'shelved');
  await archiveProject(request, name);

  await page.goto('/projects.html?status=archived');

  await expect(segment(page, 'Archived')).toHaveAttribute('aria-pressed', 'true');
  await expect(archivedRow(page, name)).toBeVisible();
});

test('the row menu links to the project\'s edit page', async ({ page, request }) => {
  const name = `proj-menu.sub-${Date.now()}`;
  await createProject(request, name, 'an outcome');
  await page.goto('/projects.html');

  await page.getByRole('button', { name: `Actions for ${name}` }).click();

  await expect(gridRow(page, name).getByRole('link', { name: 'Edit project' })).toHaveAttribute(
    'href',
    `/new-project.html?project=${encodeURIComponent(name)}`,
  );
});

test('New project opens its own page', async ({ page }) => {
  await page.goto('/projects.html');

  await page.getByRole('link', { name: '+ New project' }).click();

  await expect(page).toHaveURL(/\/new-project\.html$/);
});
