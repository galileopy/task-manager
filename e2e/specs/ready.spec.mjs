// Ready page (Elm.Ready) — the filter bar (read-only) + the edit modal and
// row Complete/Drop.
//
// Rows render as `article.comment` (non-compact TaskList): title in span.who,
// a primary-actions row (Complete / Edit / Drop) and a move-actions row
// (→ Waiting / → Someday). The filter bar is a `form.toolbar` with a context
// select, an energy select, a max-minutes input, and an "Apply" button; the
// server's ready endpoint filters by context. The Edit button opens the edit
// modal (a single `.modal-backdrop`) whose form has #title / #notes fields and
// a "Save" button.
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

const row = (page, title) => page.locator('article.comment', { hasText: title });
const modal = (page) => page.locator('.modal-backdrop');
// Filter-bar controls (form.toolbar): context select is the first select.
const contextFilter = (page) => page.locator('form.toolbar select').nth(0);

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

test('edit modal: change a field and Save persists via PATCH', async ({ page, request }) => {
  const title = `ready edit ${Date.now()}`;
  const note = `edited note ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/ready.html');
  await row(page, title).getByRole('button', { name: 'Edit' }).click();

  // Modal open; change the notes field, then Save.
  await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();
  await modal(page).locator('#notes').fill(note);
  await page.getByRole('button', { name: 'Save' }).click();

  // UI: modal closed, the row now shows the new notes text.
  await expect(modal(page)).toBeHidden();
  await expect(row(page, title).getByText(note)).toBeVisible();
  // Store: the ready list detail carries the persisted notes value.
  await expectInList(request, 'next', (t) => t.title === title && t.notes === note);
});

test('row Complete completes a ready task', async ({ page, request }) => {
  const title = `ready complete ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/ready.html');
  await row(page, title).getByRole('button', { name: 'Complete' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'next', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

test('row Drop deletes a ready task', async ({ page, request }) => {
  const title = `ready drop ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/ready.html');
  await row(page, title).getByRole('button', { name: 'Drop' }).click();

  await expect(row(page, title)).toHaveCount(0);
  await expectNotInList(request, 'next', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});
