// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Inbox page (Elm.Inbox) — the clarify modal + row Drop.
//
// The inbox lists `+in` captures as `article.comment` rows (title in span.who).
// Each row's "Clarify" button opens the modal (a single `.modal-backdrop`; when
// closed it is rendered with the `hidden` attribute). The modal form carries,
// in order, selects for: actionable (yes/no), outcome/status, project, context,
// energy — followed by a time-estimate number input, the waiting-on field, a
// notes textarea, and a tickler-date input (#tickDate). Its action row has
// "Save clarification", "Do it now", "Tickle", "Done", "Skip", "Close".
//
// Dual assertion: every write asserts the UI (row leaves the inbox, modal
// closes) AND the store (via the list / project detail GETs).

import { test, expect } from '@playwright/test';
import {
  seed,
  resetStore,
  createProject,
  getProject,
  expectInList,
  expectNotInList,
  byTitle,
} from '../helpers/store.mjs';

// A far-future date keeps a ticked task parked in the tickler for the test.
const TICK_DATE = '2027-06-01';

const row = (page, title) => page.locator('article.comment', { hasText: title });
const modal = (page) => page.locator('.modal-backdrop');
// The modal's selects, in render order.
const actionableSelect = (page) => modal(page).locator('select').nth(0);
const statusSelect = (page) => modal(page).locator('select').nth(1);
const projectSelect = (page) => modal(page).locator('select').nth(2);

async function openClarify(page, title) {
  await row(page, title).getByRole('button', { name: 'Clarify' }).click();
  await expect(page.getByRole('button', { name: 'Save clarification' })).toBeVisible();
}

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('Clarify opens the modal for the seeded inbox item', async ({ page, request }) => {
  const title = `inbox clarify open ${Date.now()}`;
  await seed.inbox(request, title);

  await page.goto('/inbox.html');
  await expect(row(page, title)).toBeVisible();
  await openClarify(page, title);

  // The modal header echoes the task title and shows the "Clarify task" label.
  await expect(modal(page).getByRole('heading', { name: title })).toBeVisible();
});

test('clarify → Next moves the item out of the inbox and into ready', async ({ page, request }) => {
  const title = `inbox to next ${Date.now()}`;
  await seed.inbox(request, title);

  await page.goto('/inbox.html');
  await openClarify(page, title);
  // Default actionable=yes, status=next — just save.
  await page.getByRole('button', { name: 'Save clarification' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'inbox', byTitle(title));
  await expectInList(request, 'next', byTitle(title));
});

test('clarify → Someday (not actionable) parks the item in someday', async ({ page, request }) => {
  const title = `inbox to someday ${Date.now()}`;
  await seed.inbox(request, title);

  await page.goto('/inbox.html');
  await openClarify(page, title);
  // Actionable=no flips the outcome options to Someday/Drop, defaulting Someday.
  await actionableSelect(page).selectOption('no');
  await expect(statusSelect(page)).toHaveValue('someday');
  await page.getByRole('button', { name: 'Save clarification' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'inbox', byTitle(title));
  await expectInList(request, 'someday', byTitle(title));
});

test('clarify → Tickle with a date moves the item into the tickler', async ({ page, request }) => {
  const title = `inbox to tickler ${Date.now()}`;
  await seed.inbox(request, title);

  await page.goto('/inbox.html');
  await openClarify(page, title);
  await modal(page).locator('#tickDate').fill(TICK_DATE);
  await page.getByRole('button', { name: 'Tickle' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'inbox', byTitle(title));
  await expectInList(request, 'tickler', byTitle(title));
});

test('clarify → project assignment files the item under the project', async ({ page, request }) => {
  const projectName = `proj-clarify-${Date.now()}`;
  const title = `inbox to project ${Date.now()}`;
  await createProject(request, projectName, 'ship it');
  await seed.inbox(request, title);

  await page.goto('/inbox.html');
  await openClarify(page, title);
  // Keep actionable=yes / status=next; pick the project (option value = its id).
  await projectSelect(page).selectOption(projectName);
  await page.getByRole('button', { name: 'Save clarification' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'inbox', byTitle(title));
  // Store: the task now belongs to the project (its detail payload lists it).
  const project = await getProject(request, projectName);
  expect(project.tasks.some((t) => t.title === title)).toBeTruthy();
});

test('Drop deletes an inbox item', async ({ page, request }) => {
  const title = `inbox drop ${Date.now()}`;
  await seed.inbox(request, title);

  await page.goto('/inbox.html');
  await row(page, title).getByRole('button', { name: 'Delete' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'inbox', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});
