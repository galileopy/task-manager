// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Settings page (Elm.Settings) — two panels: the thresholds/default-context
// form (PATCH /api/v1/settings) and the context list (create/rename/archive via
// /api/v1/contexts). The test store starts with the sidecar defaults
// (inbox 7 / waiting 14 / someday 30, no default context).
//
// Dual assertion for the write tests: the UI sticks across a full page reload
// (the store side — the value is persisted, not just held in Elm state) AND the
// sidecar-backed API GET reflects it.

import { test, expect } from '@playwright/test';
import { resetStore } from '../helpers/store.mjs';

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('renders the current threshold values', async ({ page }) => {
  await page.goto('/settings.html');

  await expect(page.locator('#inboxAgeThresholdDays')).toHaveValue('7');
  await expect(page.locator('#waitingAgeThresholdDays')).toHaveValue('14');
  await expect(page.locator('#somedayAgeThresholdDays')).toHaveValue('30');
  await expect(page.getByRole('button', { name: 'Save settings' })).toBeVisible();
});

test('changing a threshold persists across a page reload and via the API', async ({
  page,
  request,
}) => {
  await page.goto('/settings.html');

  await page.locator('#inboxAgeThresholdDays').fill('5');
  await page.getByRole('button', { name: 'Save settings' }).click();

  // Store: reload the page from scratch — the persisted value is re-fetched.
  await page.reload();
  await expect(page.locator('#inboxAgeThresholdDays')).toHaveValue('5');

  // Sidecar-backed API GET reflects the change.
  const res = await request.get('/api/v1/settings');
  expect(res.ok()).toBeTruthy();
  const settings = await res.json();
  expect(settings.inboxAgeThresholdDays).toBe(5);
});

test('adding a context appears in the list and persists via the API', async ({ page, request }) => {
  const label = `@ctx-${Date.now()}`;

  await page.goto('/settings.html');
  await page.getByPlaceholder('@laptop').fill(label);
  await page.getByRole('button', { name: 'Add context' }).click();

  // UI: the new context card appears in the context list.
  await expect(page.locator('article.comment', { hasText: label })).toBeVisible();

  // Store: GET /api/v1/contexts lists it.
  const res = await request.get('/api/v1/contexts');
  expect(res.ok()).toBeTruthy();
  const contexts = await res.json();
  expect(contexts.some((c) => c.label === label)).toBeTruthy();
});
