// Dashboard search + the All chip (Elm.Dashboard). The search box (`label`
// "search" → `input`) filters the visible list by a free-text query over the
// row's `searchText` (server-built: description + annotation text, lowercased).
// It composes with the state chip / project / tag filters and persists to the
// querystring as `?q=`. Matching is per-word AND: case-insensitive substring,
// or a length-scaled edit distance for typos (0 edits ≤3 chars, 1 for 4–6, 2
// for 7+). The All chip (`button.tab-btn` "All", rendered last) drops the
// bucket restriction so the query ranges over every live task.
//
// Search is client-side over the already-loaded view model, so these assert the
// UI only (which rows show / hide) plus the URL — there is no store round-trip
// per keystroke to assert.

import { test, expect } from '@playwright/test';
import { seed, resetStore } from '../helpers/store.mjs';

const drow = (page, title) => page.locator('table.task-table tr', { hasText: title });
const chip = (page, label) => page.locator('button.tab-btn', { hasText: label });
const searchInput = (page) => page.locator('label', { hasText: 'search' }).locator('input');

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('the All chip unions every bucket into one list', async ({ page, request }) => {
  const stamp = Date.now();
  const titles = {
    next: `dash all next ${stamp}`,
    inbox: `dash all inbox ${stamp}`,
    waiting: `dash all waiting ${stamp}`,
    someday: `dash all someday ${stamp}`,
  };
  await seed.next(request, titles.next);
  await seed.inbox(request, titles.inbox);
  await seed.waiting(request, titles.waiting);
  await seed.someday(request, titles.someday);

  await page.goto('/dashboard.html');

  // Default (Next) shows only the next task.
  await expect(drow(page, titles.next)).toBeVisible();
  await expect(drow(page, titles.inbox)).toHaveCount(0);

  // All shows every bucket's task at once, and the chip badge counts all four.
  await chip(page, 'All').click();
  await expect(page).toHaveURL(/[?&]state=all/);
  await expect(chip(page, 'All').locator('.count')).toHaveText('4');
  for (const title of Object.values(titles)) {
    await expect(drow(page, title)).toBeVisible();
  }
});

test('search narrows within the active tab and writes ?q=', async ({ page, request }) => {
  const stamp = Date.now();
  const hit = `dash zebra ${stamp}`;
  const miss = `dash walrus ${stamp}`;
  await seed.next(request, hit);
  await seed.next(request, miss);

  await page.goto('/dashboard.html');
  await expect(drow(page, hit)).toBeVisible();
  await expect(drow(page, miss)).toBeVisible();

  await searchInput(page).fill('zebra');
  await expect(page).toHaveURL(/[?&]q=zebra/);
  await expect(drow(page, hit)).toBeVisible();
  await expect(drow(page, miss)).toHaveCount(0);
  // The chip badge narrows with the query, like the other filters.
  await expect(chip(page, 'Next').locator('.count')).toHaveText('1');
});

test('search on All ranges across buckets', async ({ page, request }) => {
  const stamp = Date.now();
  const a = `dash octopus alpha ${stamp}`;
  const b = `dash octopus beta ${stamp}`;
  const other = `dash penguin unrelated ${stamp}`;
  await seed.inbox(request, a);
  await seed.someday(request, b);
  await seed.next(request, other);

  await page.goto('/dashboard.html?state=all');
  await searchInput(page).fill('octopus');

  await expect(drow(page, a)).toBeVisible();
  await expect(drow(page, b)).toBeVisible();
  await expect(drow(page, other)).toHaveCount(0);
});

test('fuzzy matching tolerates a typo in a longer word', async ({ page, request }) => {
  const stamp = Date.now();
  const title = `dash validation ${stamp}`;
  await seed.next(request, title);

  await page.goto('/dashboard.html');
  // "validaton" (missing an i) is edit-distance 1 from "validation"; the term
  // is 9 chars so the budget is 2 — it matches.
  await searchInput(page).fill('validaton');
  await expect(drow(page, title)).toBeVisible();
});

test('search matches annotation text, not just the description', async ({ page, request }) => {
  const stamp = Date.now();
  const title = `dash annotated ${stamp}`;
  const noteWord = `pineapple${stamp}`;
  const created = await seed.next(request, title);
  const res = await request.post(`/api/v1/tasks/${created.id}/annotate`, { data: { note: noteWord } });
  expect(res.ok(), `annotate -> ${res.status()}`).toBeTruthy();

  await page.goto('/dashboard.html');
  // The description has no "pineapple…"; only the annotation does.
  await searchInput(page).fill(noteWord);
  await expect(drow(page, title)).toBeVisible();
});

test('the clear button empties the query and restores the list', async ({ page, request }) => {
  const stamp = Date.now();
  const hit = `dash keep ${stamp}`;
  const miss = `dash drop ${stamp}`;
  await seed.next(request, hit);
  await seed.next(request, miss);

  await page.goto('/dashboard.html');
  await searchInput(page).fill('keep');
  await expect(drow(page, miss)).toHaveCount(0);

  await page.getByRole('button', { name: 'clear search' }).click();
  await expect(page).not.toHaveURL(/[?&]q=/);
  await expect(searchInput(page)).toHaveValue('');
  await expect(drow(page, hit)).toBeVisible();
  await expect(drow(page, miss)).toBeVisible();
});
