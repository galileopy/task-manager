// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Ready page (Elm.Ready) — the capacity filter bar, the shared catalog table,
// and the edit modal.
//
// Rows come from `GET /api/v1/ready`, decorated for the table and each carrying
// its raw `record` (what the modal edits). Rows render as `tr` in
// `table.task-table`; row actions live behind the per-row "⋯" popover, where
// "Edit…" (button.edit-toggle) is Ready's own extra item and opens the modal.
// The capacity bar is a `form.toolbar` with a context select, an energy select,
// a max-minutes input and "Apply"; it refetches the endpoint.
//
// Dual assertion: writes assert the UI (row/modal state) AND the store (via the
// ready list GET, exposed here as the `next` list).

import { test, expect } from '@playwright/test';
import {
  seed,
  resetStore,
  createContext,
  expectInList,
  expectNotInList,
  byTitle,
} from '../helpers/store.mjs';
import { row, menuAction, openRowForm } from '../helpers/table.mjs';

const modal = (page) => page.locator('.modal-backdrop');
// Capacity-bar controls (form.toolbar): the context select is the first select.
const contextFilter = (page) => page.locator('form.toolbar select').nth(0);

// Open a row's edit modal through the popover menu.
const openEdit = (page, title) => openRowForm(page, title, 'edit-toggle');

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('lists the seeded ready set', async ({ page, request }) => {
  const a = `ready list A ${Date.now()}`;
  const b = `ready list B ${Date.now()}`;
  await seed.next(request, a);
  await seed.next(request, b);

  await page.goto('/ready.html');

  await expect(row(page, a)).toBeVisible();
  await expect(row(page, b)).toBeVisible();
});

test('context filter narrows the list to the matching context', async ({ page, request }) => {
  const ctxA = `CtxA${Date.now()}`;
  const ctxB = `CtxB${Date.now()}`;
  const inA = `ready in A ${Date.now()}`;
  const inB = `ready in B ${Date.now()}`;
  await createContext(request, ctxA);
  await createContext(request, ctxB);
  await seed.nextInContext(request, inA, ctxA);
  await seed.nextInContext(request, inB, ctxB);

  await page.goto('/ready.html');
  // Unfiltered: both rows present.
  await expect(row(page, inA)).toBeVisible();
  await expect(row(page, inB)).toBeVisible();

  // Filter to ctxA and apply — only the ctxA task remains.
  await contextFilter(page).selectOption(ctxA);
  await page.getByRole('button', { name: 'Apply' }).click();

  await expect(row(page, inA)).toBeVisible();
  await expect(row(page, inB)).toHaveCount(0);
});

test('the menu offers no Next item — every row here is already next', async ({ page, request }) => {
  const title = `ready no-op ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/ready.html');
  await row(page, title).locator('button.menu-toggle').click();

  await expect(row(page, title).getByRole('button', { name: 'Next', exact: true })).toHaveCount(0);
});

test('edit modal: change a field and Save persists via PATCH', async ({ page, request }) => {
  const title = `ready edit ${Date.now()}`;
  const note = `edited note ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/ready.html');
  await openEdit(page, title);

  // Modal open; change the notes field, then Save.
  await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();
  await modal(page).locator('#notes').fill(note);
  await page.getByRole('button', { name: 'Save' }).click();

  // UI: modal closed, the row now shows the new notes text.
  await expect(modal(page)).toBeHidden();
  await expect(row(page, title).locator('.body-note')).toContainText(note);
  // Store: the ready list detail carries the persisted notes value.
  await expectInList(request, 'next', (t) => t.title === title && t.notes === note);
});

test('Done completes a ready task', async ({ page, request }) => {
  const title = `ready done ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/ready.html');
  await menuAction(page, title, 'Done');

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'next', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('Drop deletes a ready task', async ({ page, request }) => {
  const title = `ready drop ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/ready.html');
  await menuAction(page, title, 'Drop');

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'next', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('edit modal: renaming via the title field persists', async ({ page, request }) => {
  const before = `ready rename before ${Date.now()}`;
  const after = `ready rename after ${Date.now()}`;
  await seed.next(request, before);

  await page.goto('/ready.html');
  await openEdit(page, before);
  await modal(page).locator('#title').fill(after);
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(modal(page)).toBeHidden();
  await expect(row(page, after)).toBeVisible();
  await expectInList(request, 'next', byTitle(after));
  await expectNotInList(request, 'next', byTitle(before));
});

test('ready endpoint honors max_minutes and max_energy caps', async ({ request }) => {
  const quick = `ready cap quick ${Date.now()}`;
  const slow = `ready cap slow ${Date.now()}`;
  const q = await seed.next(request, quick);
  const s = await seed.next(request, slow);
  await request.patch(`/api/v1/tasks/${q.id}`, { data: { timeEstimateMinutes: 10, energy: 'low' } });
  await request.patch(`/api/v1/tasks/${s.id}`, { data: { timeEstimateMinutes: 120, energy: 'high' } });

  const byMinutes = await (await request.get('/api/v1/tasks/ready?max_minutes=30')).json();
  expect(byMinutes.some(byTitle(quick))).toBe(true);
  expect(byMinutes.some(byTitle(slow))).toBe(false);

  const byEnergy = await (await request.get('/api/v1/tasks/ready?max_energy=low')).json();
  expect(byEnergy.some(byTitle(quick))).toBe(true);
  expect(byEnergy.some(byTitle(slow))).toBe(false);
});
