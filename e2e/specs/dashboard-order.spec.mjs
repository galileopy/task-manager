// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The dashboard's manual work order and paging: the move-up / move-down buttons
// (`td.c-move`, written through POST /api/v1/tasks/:id/move) and the pager
// (`.pager`) below the table. Dashboard.elm's module doc holds the rules both follow.

import { test, expect } from '@playwright/test';
import { seed, resetStore } from '../helpers/store.mjs';
import { row } from '../helpers/table.mjs';

const catalog = (page) => page.locator('section', { has: page.locator('h2', { hasText: 'Catalog' }) });
const titles = (page) => catalog(page).locator('td.c-desc span.desc').allTextContents();
const moveBtn = (page, title, label) => row(page, title).getByRole('button', { name: label });
const sortSelect = (page) => page.locator('label', { hasText: 'sort' }).locator('select');
const rowsSelect = (page) => page.locator('label', { hasText: 'rows' }).locator('select');
const pagerRange = (page) => page.locator('.pager-range');
const waitForRange = (page, range) => pagerRange(page).filter({ hasText: range }).waitFor();
const pagerButton = (page, label) => page.getByRole('button', { name: label });
const PAGE_SIZE_KEY = 'dashboardPageSize';

// The store's work order for the next bucket: ranked first, lowest first, then
// unranked by urgency — the rule the server and the client both sort by.
async function storedOrder(request) {
  const res = await request.get('/api/v1/dashboard');
  expect(res.ok()).toBeTruthy();
  const { next } = (await res.json()).states;
  const rankOf = (t) => (t.rank === null ? Infinity : t.rank);
  return next
    .sort((a, b) => rankOf(a) - rankOf(b) || b.urgency - a.urgency || a.uuid.localeCompare(b.uuid))
    .map((t) => t.desc);
}

// Three next actions whose urgency (by priority) puts them in A, B, C order.
async function seedThree(request) {
  const stamp = Date.now();
  const names = { A: `order A ${stamp}`, B: `order B ${stamp}`, C: `order C ${stamp}` };
  for (const [key, priority] of [['A', 'high'], ['B', 'normal'], ['C', 'low']]) {
    const t = await seed.next(request, names[key]);
    const res = await request.patch(`/api/v1/tasks/${t.id}`, { data: { priority } });
    expect(res.ok()).toBeTruthy();
  }
  return names;
}

// Twelve next actions of equal urgency.
async function seedTwelve(request, prefix) {
  const stamp = Date.now();
  for (let i = 1; i <= 12; i++) await seed.next(request, `${prefix} ${String(i).padStart(2, '0')} ${stamp}`);
}

async function openSecondPage(page) {
  await page.goto('/dashboard.html');
  await waitForRange(page, '1–5 of 12');
  const firstPage = await titles(page);
  await pagerButton(page, 'Next page').click();
  await waitForRange(page, '6–10 of 12');
  const [top] = await titles(page);
  return { firstPage, top };
}

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('the catalog opens sorted by rank, in urgency order before anything is moved', async ({ page, request }) => {
  const { A, B, C } = await seedThree(request);

  await page.goto('/dashboard.html');

  await expect(sortSelect(page)).toHaveValue('rank');
  await expect.poll(() => titles(page)).toEqual([A, B, C]);
  await expect(moveBtn(page, A, 'Move up')).toBeDisabled();
  await expect(moveBtn(page, C, 'Move down')).toBeDisabled();
});

test('move down reorders the row and stores the new order', async ({ page, request }) => {
  const { A, B, C } = await seedThree(request);
  await page.goto('/dashboard.html');
  await expect.poll(() => titles(page)).toEqual([A, B, C]);

  await moveBtn(page, A, 'Move down').click();

  await expect.poll(() => titles(page)).toEqual([B, A, C]);
  await expect.poll(() => storedOrder(request)).toEqual([B, A, C]);
});

test('a move shows before the server answers', async ({ page, request }) => {
  // Arrange
  const { A, B, C } = await seedThree(request);
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route('**/api/v1/tasks/*/move', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/dashboard.html');
  await expect.poll(() => titles(page)).toEqual([A, B, C]);

  // Act
  await moveBtn(page, A, 'Move down').click();

  // Assert — the write is still held, so this order can only be the optimistic one.
  await expect.poll(() => titles(page)).toEqual([B, A, C]);
  const storedWhileHeld = await storedOrder(request);
  expect(storedWhileHeld).toEqual([A, B, C]);
  release();
  await expect.poll(() => storedOrder(request)).toEqual([B, A, C]);
  await expect.poll(() => titles(page)).toEqual([B, A, C]);
});

test('move up twice climbs two places', async ({ page, request }) => {
  const { A, B, C } = await seedThree(request);
  await page.goto('/dashboard.html');
  await expect.poll(() => titles(page)).toEqual([A, B, C]);

  await moveBtn(page, C, 'Move up').click();
  await expect.poll(() => titles(page)).toEqual([A, C, B]);
  await moveBtn(page, C, 'Move up').click();

  await expect.poll(() => titles(page)).toEqual([C, A, B]);
  await expect.poll(() => storedOrder(request)).toEqual([C, A, B]);
});

test('the move buttons show only while the list is sorted by rank', async ({ page, request }) => {
  const { A } = await seedThree(request);
  await page.goto('/dashboard.html');
  await expect(moveBtn(page, A, 'Move down')).toBeVisible();

  await sortSelect(page).selectOption('due');

  await expect(row(page, A)).toBeVisible();
  await expect(row(page, A).locator('td.c-move')).toHaveCount(0);
});

test('the pager opens at five rows per page', async ({ page, request }) => {
  await seedTwelve(request, 'paged');

  await page.goto('/dashboard.html');

  await expect(rowsSelect(page)).toHaveValue('5');
  await expect(pagerRange(page)).toHaveText('1–5 of 12');
  await expect.poll(async () => (await titles(page)).length).toBe(5);
});

test('next page steps to the last page, where it goes disabled', async ({ page, request }) => {
  await seedTwelve(request, 'paged');
  await page.goto('/dashboard.html');

  await pagerButton(page, 'Next page').click();
  await pagerButton(page, 'Next page').click();

  await expect(pagerRange(page)).toHaveText('11–12 of 12');
  await expect(pagerButton(page, 'Next page')).toBeDisabled();
});

for (const [size, range, count] of [['10', '1–10 of 12', 10], ['all', '1–12 of 12', 12]]) {
  test(`choosing ${size} rows widens the page`, async ({ page, request }) => {
    await seedTwelve(request, 'paged');
    await page.goto('/dashboard.html');

    await rowsSelect(page).selectOption(size);

    await expect(pagerRange(page)).toHaveText(range);
    await expect.poll(async () => (await titles(page)).length).toBe(count);
  });
}

test('moving up the top row of a page leaves that page open without it', async ({ page, request }) => {
  await seedTwelve(request, 'edge');
  const { top } = await openSecondPage(page);

  await moveBtn(page, top, 'Move up').click();

  await expect(row(page, top)).toHaveCount(0);
  await expect(pagerRange(page)).toHaveText('6–10 of 12');
});

test('moving up the top row of a page puts it at the bottom of the page before', async ({ page, request }) => {
  // Arrange
  await seedTwelve(request, 'edge');
  const { firstPage, top } = await openSecondPage(page);

  // Act
  await moveBtn(page, top, 'Move up').click();
  await pagerButton(page, 'Previous page').click();

  // Assert
  await expect.poll(() => titles(page)).toEqual([...firstPage.slice(0, 4), top]);
  await expect.poll(async () => (await storedOrder(request)).slice(0, 5)).toEqual([...firstPage.slice(0, 4), top]);
});

test('a chosen page size survives a reload', async ({ page, request }) => {
  await seedTwelve(request, 'kept');
  await page.goto('/dashboard.html');
  await rowsSelect(page).selectOption('50');
  await page.waitForFunction((key) => localStorage.getItem(key) === '50', PAGE_SIZE_KEY);

  await page.reload();

  await expect(rowsSelect(page)).toHaveValue('50');
  await expect(pagerRange(page)).toHaveText('1–12 of 12');
});

test('the page size is one choice for every chip', async ({ page, request }) => {
  await seedTwelve(request, 'shared');
  for (let i = 1; i <= 12; i++) await seed.inbox(request, `shared inbox ${i}`);
  await page.goto('/dashboard.html');
  await rowsSelect(page).selectOption('all');

  await page.locator('button.tab-btn', { hasText: 'Inbox' }).click();

  await expect(pagerRange(page)).toHaveText('1–12 of 12');
  await expect(rowsSelect(page)).toHaveValue('all');
});

test('a stored size that is not one of the choices falls back to five', async ({ page, request }) => {
  await seedTwelve(request, 'stale');
  await page.addInitScript((key) => localStorage.setItem(key, '7'), PAGE_SIZE_KEY);

  await page.goto('/dashboard.html');

  await expect(rowsSelect(page)).toHaveValue('5');
  await expect(pagerRange(page)).toHaveText('1–5 of 12');
});
