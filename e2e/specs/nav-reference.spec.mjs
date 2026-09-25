// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Side-nav Reference section (app/base.js). The JS-owned page shell lists every
// pending reference card under its project, each a link to the card page, so a
// project's links/paths are one click away from any page. Read-only: the
// section only reflects GET /api/v1/tasks/reference, so there is no store
// outcome to assert beyond the seed.

import { test, expect } from '@playwright/test';
import { seed, resetStore, createProject } from '../helpers/store.mjs';

const navSection = (page) => page.locator('.aside-nav .js-nav-reference');

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('the side nav lists reference cards grouped by project, linking to each card', async ({ page, request }) => {
  const stamp = Date.now();
  const alpha = `alpha-${stamp}`;
  const beta = `beta-${stamp}`;
  await createProject(request, alpha);
  await createProject(request, beta);
  const alphaCard = await seed.projectReference(request, `alpha card ${stamp}`, alpha);
  const betaCard = await seed.projectReference(request, `beta card ${stamp}`, beta);
  const plain = `plain next ${stamp}`;
  await seed.next(request, plain);

  await page.goto('/');
  const section = navSection(page);
  await expect(section).toBeVisible();
  await expect(section.locator('.nav-group-title', { hasText: alpha })).toBeVisible();
  await expect(section.locator('.nav-group-title', { hasText: beta })).toBeVisible();

  const alphaLink = section.getByRole('link', { name: alphaCard.title });
  await expect(alphaLink).toHaveAttribute('href', `/card.html?id=${alphaCard.id}`);
  await expect(section.getByRole('link', { name: betaCard.title })).toHaveAttribute(
    'href',
    `/card.html?id=${betaCard.id}`,
  );
  await expect(section.getByText(plain)).toHaveCount(0);

  await alphaLink.click();
  await expect(page).toHaveURL(`/card.html?id=${alphaCard.id}`);
  await expect(page.locator('.js-card-title')).toHaveText(alphaCard.title);
  // On the card's own page, its nav link is the active one.
  await expect(navSection(page).getByRole('link', { name: alphaCard.title })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('the side nav has no Reference section when there are no reference cards', async ({ page, request }) => {
  const plain = `plain next ${Date.now()}`;
  await seed.next(request, plain);

  // The section renders after its own fetch, so wait on that response (not just
  // the static nav) before reading the absence — otherwise the check could run
  // before the nav had a chance to render the section.
  const cardsLoaded = page.waitForResponse((res) => res.url().endsWith('/api/v1/tasks/reference'));
  await page.goto('/');
  await cardsLoaded;
  await expect(page.locator('.aside-nav')).toBeVisible();
  await expect(navSection(page)).toHaveCount(0);
});
