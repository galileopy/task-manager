// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez

import { test, expect } from '@playwright/test';
import { resetStore, createProject, getProject } from '../helpers/store.mjs';

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

const createButton = (page) => page.getByRole('button', { name: 'Create project' });

const nameField = (page) => page.locator('#np-name');

test('picking a parent previews the full name the project is filed under', async ({ page, request }) => {
  const parent = `np-parent-${Date.now()}`;
  await createProject(request, parent, 'the parent');
  await page.goto('/new-project.html');
  await nameField(page).fill('first steps');

  await page.getByLabel('Parent project').selectOption(parent);

  await expect(page.getByText(`Filed as ${parent}.first-steps`)).toBeVisible();
});

test('creates a subproject with its first next action, status and cadence', async ({ page, request }) => {
  // Arrange
  const parent = `np-parent-${Date.now()}`;
  const full = `${parent}.first-steps`;
  await createProject(request, parent, 'the parent');
  await page.goto('/new-project.html');
  const created = page.getByRole('region', { name: 'Project created' });

  // Act
  await nameField(page).fill('first steps');
  await page.getByLabel('Parent project').selectOption(parent);
  await page.locator('#np-outcome').fill('the steps are taken');
  await page.locator('#np-next').fill('take the first step');
  await page.getByRole('button', { name: 'On hold' }).click();
  await page.getByRole('button', { name: '2 weeks' }).click();
  await createButton(page).click();
  await created.waitFor();
  const project = await getProject(request, full);

  // Assert (UI)
  await expect(created).toContainText(`Created ${full}`);
  await expect(created.getByRole('link', { name: 'Open project' })).toHaveAttribute('href', `/project.html?project=${full}`);

  // Assert (store)
  expect(project).toMatchObject({ outcome: 'the steps are taken', status: 'on_hold', reviewCadenceDays: 14 });
  expect(project.tasks.map((t) => [t.title, t.status])).toEqual([['take the first step', 'next']]);
});

test('Create another clears the form for the next project', async ({ page }) => {
  await page.goto('/new-project.html');
  await nameField(page).fill(`np-again-${Date.now()}`);
  await createButton(page).click();

  await page.getByRole('button', { name: 'Create another' }).click();

  await expect(nameField(page)).toHaveValue('');
  await expect(createButton(page)).toBeDisabled();
});

test('a name already in use cannot be created', async ({ page, request }) => {
  const taken = `np-taken-${Date.now()}`;
  await createProject(request, taken, 'already here');
  await page.goto('/new-project.html');

  await nameField(page).fill(taken);

  await expect(page.getByText(`${taken} already exists.`)).toBeVisible();
  await expect(createButton(page)).toBeDisabled();
});

test('a name with characters a name cannot hold cannot be created', async ({ page }) => {
  await page.goto('/new-project.html');

  await nameField(page).fill('what?');

  await expect(page.getByText('Only letters, digits')).toBeVisible();
  await expect(createButton(page)).toBeDisabled();
});
