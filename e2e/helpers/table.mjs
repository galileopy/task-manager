// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Locators for the shared catalog table (`CatalogTable.elm`), which every list
// page now renders: the dashboard, Today, Ready, Someday, Tickler, Waiting and
// Project detail. Rows are `tr` inside `table.task-table`; the row's actions sit
// behind a per-row "⋯" popover (`button.menu-toggle`), except start/done which
// is the always-visible default button.

import { expect } from '@playwright/test';

const MENU_TOGGLE_SELECTOR = 'button.menu-toggle';

/** The row carrying a given task description. */
export const row = (page, title) => page.locator('table.task-table tr', { hasText: title });

/** Open a row's popover menu and click one of its items by label. */
export async function menuAction(page, title, label) {
  const r = row(page, title);
  await r.locator(MENU_TOGGLE_SELECTOR).click();
  await r.getByRole('button', { name: label }).click();
}

/** Open a row's popover and click the item that opens an inline form. */
export async function openRowForm(page, title, toggleClass) {
  const r = row(page, title);
  await r.locator(MENU_TOGGLE_SELECTOR).click();
  await r.locator(`button.${toggleClass}`).click();
  return r;
}

// Locators for the shared project table (`ProjectTable.elm`), rendered by the
// Projects page and the Weekly review's two project panels. It is a sibling of
// the catalog table, not the same one: rows are `tr` inside
// `table.project-table`, and every row action is a plain button/link in the
// row's actions cell (there is no per-row popover — a project has no row menu).

/** The project row carrying a given project name. */
export const projectRow = (page, name) =>
  page.locator('table.project-table tr', { hasText: name });

/** Click one of a project row's actions by label. */
export async function projectAction(page, name, label) {
  await projectRow(page, name).getByRole('button', { name: label }).click();
}

/** The rendered annotations for a task, read back off the dashboard view model. */
export async function dashboardAnnotations(request, title) {
  const body = await fetchDashboard(request);
  const found = allDashboardTasks(body).find((t) => t.desc === title);
  return found ? found.annotations.join(' · ') : null;
}

/** GET the dashboard view model, asserting the request succeeded. */
async function fetchDashboard(request) {
  const res = await request.get('/api/v1/dashboard');
  expect(res.ok()).toBeTruthy();
  return res.json();
}

/** Every task the dashboard view model renders, across its in-progress and state buckets. */
function allDashboardTasks(body) {
  return [...body.inProgress.tasks, ...Object.values(body.states).flat()];
}
