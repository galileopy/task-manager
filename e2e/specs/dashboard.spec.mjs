// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Dashboard page (Elm.Dashboard) — the homepage. `GET /api/v1/dashboard`
// returns a pre-built view model: in-progress (started) tasks pinned on top,
// then one filterable list driven by a single-select state chip
// (next|inbox|waiting|someday), a project filter, a tag filter, and a sort
// (rank|due|project|urgency; moves and paging live in dashboard-order.spec).
// Filter state is per-chip and held in memory: each chip keeps its own project/tag/sort/search, so switching chips and coming
// back restores them, but nothing is persisted (no querystring, no storage) —
// a reload opens on the default chip with filters cleared. The project/tag
// dropdowns offer only what exists in the current bucket. A "Reset" button
// clears the active chip's filters.
//
// Rows render as `tr` in a `table.task-table`; the description sits in
// `td.c-desc span.desc`. The state chips are `button.tab-btn` (label + count);
// clicking one fires SetState (no URL change). The inline note/tick
// forms are `form.annot-form` / `form.tick-form` inside each row.
//
// Dual assertion: the inline writes assert the UI (row/section state) AND the
// store — read back through the dashboard view model itself (annotations are
// only surfaced there, not on the /api/v1 task record) and the tickler list.

import { test, expect } from '@playwright/test';
import {
  seed,
  resetStore,
  createProject,
  expectInList,
  expectNotInList,
  byTitle,
} from '../helpers/store.mjs';

// A dashboard row: a table row carrying the task's description text.
const drow = (page, title) => page.locator('table.task-table tr', { hasText: title });
const chip = (page, label) => page.locator('button.tab-btn', { hasText: label });

// Read the view model back and return the annotations rendered for a task
// (matched by its description). This is the store side for the annotate test —
// the /api/v1 task record does not carry TW annotations, only the dashboard
// view model does.
async function dashboardAnnotations(request, title) {
  const res = await request.get('/api/v1/dashboard');
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  const all = [...body.inProgress.tasks, ...Object.values(body.states).flat()];
  const row = all.find((t) => t.desc === title);
  return row ? row.annotations.join(' · ') : null;
}

// Seed one task in each of the four states plus one started task. Returns the
// titles keyed by state.
async function seedAllStates(request) {
  const stamp = Date.now();
  const titles = {
    next: `dash next ${stamp}`,
    inbox: `dash inbox ${stamp}`,
    waiting: `dash waiting ${stamp}`,
    someday: `dash someday ${stamp}`,
    started: `dash started ${stamp}`,
  };
  await seed.next(request, titles.next);
  await seed.inbox(request, titles.inbox);
  await seed.waiting(request, titles.waiting);
  await seed.someday(request, titles.someday);
  const started = await seed.next(request, titles.started);
  // Start it via the dashboard write route so partition() files it under
  // in-progress (start.any:), not the Next list.
  const res = await request.post(`/api/v1/tasks/${started.id}/start`);
  expect(res.ok(), `start ${started.id} -> ${res.status()}`).toBeTruthy();
  return titles;
}

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

test('in-progress tasks are pinned in their own section on top', async ({ page, request }) => {
  const titles = await seedAllStates(request);

  await page.goto('/dashboard.html');

  // The In progress section renders, and the started task lives inside it.
  const section = page.locator('section', { hasText: 'In progress' });
  await expect(section.getByText('In progress')).toBeVisible();
  await expect(section.locator('tr', { hasText: titles.started })).toBeVisible();
});

test('each state chip filters the list to its bucket', async ({ page, request }) => {
  const titles = await seedAllStates(request);

  await page.goto('/dashboard.html');

  // Default state is `next`: the next task shows, the others do not.
  await expect(drow(page, titles.next)).toBeVisible();
  await expect(drow(page, titles.inbox)).toHaveCount(0);

  // Inbox chip.
  await chip(page, 'Inbox').click();
  await expect(drow(page, titles.inbox)).toBeVisible();
  await expect(drow(page, titles.next)).toHaveCount(0);

  // Waiting chip.
  await chip(page, 'Waiting').click();
  await expect(drow(page, titles.waiting)).toBeVisible();

  // Someday chip.
  await chip(page, 'Someday').click();
  await expect(drow(page, titles.someday)).toBeVisible();

  // Back to Next.
  await chip(page, 'Next').click();
  await expect(drow(page, titles.next)).toBeVisible();
});

test('the project filter narrows the list to the selected project', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `dashproj-${stamp}`;
  const inProject = `dash in project ${stamp}`;
  const noProject = `dash no project ${stamp}`;
  await createProject(request, project, 'ship it');
  await seed.projectTask(request, inProject, project);
  await seed.next(request, noProject);

  await page.goto('/dashboard.html');
  // Both next tasks visible unfiltered, and the Next chip counts both.
  await expect(drow(page, inProject)).toBeVisible();
  await expect(drow(page, noProject)).toBeVisible();
  await expect(chip(page, 'Next').locator('.count')).toHaveText('2');

  // Select the project — only its task remains, and the URL carries project=.
  // Identify the project select by its "All projects" option (the "project"
  // label text also matches the sort control's "Project" option).
  const projectSelect = page
    .locator('select')
    .filter({ has: page.locator('option', { hasText: 'All projects' }) });
  await projectSelect.selectOption(project);
  await expect(drow(page, inProject)).toBeVisible();
  await expect(drow(page, noProject)).toHaveCount(0);
  // The chip count narrows with the filter — Next now reflects only the one
  // project task, not the store-wide total.
  await expect(chip(page, 'Next').locator('.count')).toHaveText('1');
});

test('each sort option is selectable and reorders without dropping rows', async ({
  page,
  request,
}) => {
  const stamp = Date.now();
  const a = `dash sort A ${stamp}`;
  const b = `dash sort B ${stamp}`;
  await seed.next(request, a);
  await seed.next(request, b);

  await page.goto('/dashboard.html');
  const sortSelect = page.locator('label', { hasText: 'sort' }).locator('select');

  await sortSelect.selectOption('project');
  await expect(drow(page, a)).toBeVisible();
  await expect(drow(page, b)).toBeVisible();

  await sortSelect.selectOption('urgency');
  await expect(drow(page, a)).toBeVisible();

  await sortSelect.selectOption('due');
  await expect(drow(page, a)).toBeVisible();
  await expect(drow(page, b)).toBeVisible();
});

test('a chip keeps its own filter when you switch away and back', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `dashkeep-${stamp}`;
  const inProject = `dash keep in project ${stamp}`;
  const noProject = `dash keep no project ${stamp}`;
  await createProject(request, project, 'ship it');
  await seed.projectTask(request, inProject, project);
  await seed.next(request, noProject);
  await seed.someday(request, `dash keep someday ${stamp}`);

  await page.goto('/dashboard.html');
  const projectSelect = page
    .locator('select')
    .filter({ has: page.locator('option', { hasText: 'All projects' }) });

  // Filter the Next chip by the project.
  await projectSelect.selectOption(project);
  await expect(drow(page, inProject)).toBeVisible();
  await expect(drow(page, noProject)).toHaveCount(0);

  // Switch to Someday and back to Next: the Next chip's project filter survives.
  await chip(page, 'Someday').click();
  await expect(drow(page, inProject)).toHaveCount(0);
  await chip(page, 'Next').click();
  await expect(drow(page, inProject)).toBeVisible();
  await expect(drow(page, noProject)).toHaveCount(0);
});

test('the project dropdown lists only projects present in the current bucket', async ({
  page,
  request,
}) => {
  const stamp = Date.now();
  const nextProj = `dashnext-${stamp}`;
  const somedayProj = `dashsomeday-${stamp}`;
  await createProject(request, nextProj, 'ship it');
  await createProject(request, somedayProj, 'ship it');
  await seed.projectTask(request, `dash opt next ${stamp}`, nextProj);
  const sd = await seed.projectTask(request, `dash opt someday ${stamp}`, somedayProj);
  // Move the someday-project task into the someday bucket (keeping its project).
  const res = await request.patch(`/api/v1/tasks/${sd.id}`, { data: { status: 'someday' } });
  expect(res.ok(), `someday ${sd.id} -> ${res.status()}`).toBeTruthy();

  await page.goto('/dashboard.html');
  const projectSelect = page
    .locator('select')
    .filter({ has: page.locator('option', { hasText: 'All projects' }) });

  // On Next: the next-bucket project is offered, the someday-only one is not.
  await expect(projectSelect.locator('option', { hasText: nextProj })).toHaveCount(1);
  await expect(projectSelect.locator('option', { hasText: somedayProj })).toHaveCount(0);

  // On Someday: the offering flips.
  await chip(page, 'Someday').click();
  await expect(projectSelect.locator('option', { hasText: somedayProj })).toHaveCount(1);
  await expect(projectSelect.locator('option', { hasText: nextProj })).toHaveCount(0);
});

test('Reset clears the active chip back to defaults', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `dashreset-${stamp}`;
  const inProject = `dash reset in project ${stamp}`;
  const noProject = `dash reset no project ${stamp}`;
  await createProject(request, project, 'ship it');
  await seed.projectTask(request, inProject, project);
  await seed.next(request, noProject);

  await page.goto('/dashboard.html');
  const reset = page.locator('button', { hasText: 'Reset' });
  const projectSelect = page
    .locator('select')
    .filter({ has: page.locator('option', { hasText: 'All projects' }) });

  // Nothing filtered yet: Reset is disabled.
  await expect(reset).toBeDisabled();

  await projectSelect.selectOption(project);
  await expect(drow(page, noProject)).toHaveCount(0);
  await expect(reset).toBeEnabled();

  await reset.click();
  await expect(reset).toBeDisabled();
  await expect(drow(page, inProject)).toBeVisible();
  await expect(drow(page, noProject)).toBeVisible();
});

test('the copy-id button has a fixed box that contains its widest state', async ({
  page,
  request,
}) => {
  const title = `dash copybox ${Date.now()}`;
  await seed.next(request, title);
  await page.goto('/dashboard.html');

  const btn = drow(page, title).locator('button.copy-id');
  await expect(btn).toBeVisible();

  // The rendered box width, and the natural content width of the WIDEST state
  // (icon + "copied"), measured with the same box but width:auto. The box must
  // be at least as wide as that state, or clicking to "copied" would grow it and
  // shove the row (the regression this guards).
  const { boxWidth, widestContent } = await btn.evaluate((el) => {
    const box = el.getBoundingClientRect().width;
    const clone = el.cloneNode(false);
    Object.assign(clone.style, {
      width: 'auto',
      minWidth: '0',
      position: 'absolute',
      visibility: 'hidden',
    });
    const icon = el.querySelector('.icon')?.outerHTML ?? '';
    clone.innerHTML = `${icon}<span class="copy-id-label">copied</span>`;
    document.body.appendChild(clone);
    const content = clone.getBoundingClientRect().width;
    clone.remove();
    return { boxWidth: box, widestContent: content };
  });

  expect(boxWidth).toBeGreaterThanOrEqual(widestContent);
});

test('inline annotate form adds a note (surfaced in the view model)', async ({ page, request }) => {
  const title = `dash annotate ${Date.now()}`;
  const note = `note-${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/dashboard.html');
  const row = drow(page, title);
  // Note is now behind the per-row actions popover; open it first.
  await row.locator('button.menu-toggle').click();
  await row.locator('button.annot-toggle').click();
  const input = row.locator('input.annot-input');
  await expect(input).toBeVisible();
  await input.fill(note);
  await input.press('Enter');

  // Store: the reloaded view model carries the annotation for this task.
  await expect
    .poll(() => dashboardAnnotations(request, title))
    .toContain(note);
  // UI: annotating does not move the task off the Next list.
  await expect(drow(page, title)).toBeVisible();
  // UI: the annotation actually RENDERS in the row. metaBits/annotations go
  // through the <inner-html> custom element (Elm 0.19 neuters property
  // "innerHTML"); this asserts that splice path works so it can't silently
  // blank out again.
  await expect(drow(page, title).locator('.body-note')).toContainText(note);
});

test('annotations render server-side markdown (link + bold)', async ({ page, request }) => {
  const title = `dash md ${Date.now()}`;
  const note = `[docs](https://example.com/x) and **bold**`;
  await seed.next(request, title);

  await page.goto('/dashboard.html');
  const row = drow(page, title);
  await row.locator('button.menu-toggle').click();
  await row.locator('button.annot-toggle').click();
  const input = row.locator('input.annot-input');
  await input.fill(note);
  await input.press('Enter');

  // The markdown link becomes a real anchor (label as text, http href) and the
  // **bold** becomes a <strong> — both inside the plain .body-note block.
  const link = drow(page, title).locator('.body-note a');
  await expect(link).toHaveText('docs');
  await expect(link).toHaveAttribute('href', 'https://example.com/x');
  await expect(drow(page, title).locator('.body-note strong')).toHaveText('bold');
});

test('a row action refreshes the list in place — the task drops out and the chip count falls', async ({
  page,
  request,
}) => {
  const stay = `dash stay ${Date.now()}`;
  const move = `dash move ${Date.now()}`;
  await seed.next(request, stay);
  await seed.next(request, move);

  await page.goto('/dashboard.html');
  // Both on the Next list, chip counts two.
  await expect(drow(page, move)).toBeVisible();
  await expect(chip(page, 'Next').locator('.count')).toHaveText('2');

  // Send one to Someday from its row menu — no manual reload.
  const row = drow(page, move);
  await row.locator('button.menu-toggle').click();
  await row.getByRole('button', { name: 'Someday' }).click();

  // The moved task leaves the Next list, the other stays, and the chip count
  // drops to one — all from the automatic refetch after the write.
  await expect(drow(page, move)).toHaveCount(0);
  await expect(drow(page, stay)).toBeVisible();
  await expect(chip(page, 'Next').locator('.count')).toHaveText('1');
});

test('inline tick form defers the task into the tickler', async ({ page, request }) => {
  const title = `dash tick ${Date.now()}`;
  const date = '2027-09-01';
  await seed.next(request, title);

  await page.goto('/dashboard.html');
  const row = drow(page, title);
  // Tickler is now behind the per-row actions popover; open it first.
  await row.locator('button.menu-toggle').click();
  await row.locator('button.tick-toggle').click();
  await row.locator('input.tick-input').fill(date);
  await row.locator('button.tick-set').click();

  // UI: the ticked task leaves the Next list.
  await expect(drow(page, title)).toHaveCount(0);
  // Store: it now sits in the tickler.
  await expectInList(request, 'tickler', byTitle(title));
});

// The waiting form lives behind the per-row actions popover, so every waiting
// test opens the menu then the form.
const openWaitingForm = async (row) => {
  await row.locator('button.menu-toggle').click();
  await row.locator('button.waiting-toggle').click();
};

test('inline waiting form parks the task on a named blocker', async ({ page, request }) => {
  const title = `dash waiting ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/dashboard.html');
  const row = drow(page, title);
  await openWaitingForm(row);
  await row.locator('input.waiting-input').fill('Alice');
  await row.locator('button.waiting-set').click();

  // UI: the task leaves the Next list.
  await expect(drow(page, title)).toHaveCount(0);
  // Store: it is waiting, on Alice.
  await expectInList(request, 'waiting', (t) => t.title === title && t.waitingOn === 'Alice');
});

test('the waiting form prefills the current blocker for an already-waiting task', async ({
  page,
  request,
}) => {
  const title = `dash waiting prefill ${Date.now()}`;
  await seed.waiting(request, title, 'Alice');

  await page.goto('/dashboard.html');
  await chip(page, 'Waiting').click();
  const row = drow(page, title);
  await row.locator('button.menu-toggle').click();
  // Already waiting, so the item reads as an edit rather than an entry action.
  await expect(row.getByRole('button', { name: 'Blocker…' })).toBeVisible();
  await row.locator('button.waiting-toggle').click();
  await expect(row.locator('input.waiting-input')).toHaveValue('Alice');

  await row.locator('input.waiting-input').fill('Bob');
  await row.locator('button.waiting-set').click();

  // The row stays in the waiting list, so there is no disappearance to wait on.
  // Reopening the form is the UI-side assertion *and* the barrier: its value
  // comes from the refetched view model, so it only reads "Bob" once the write
  // has landed and the dashboard has reloaded.
  await openWaitingForm(row);
  await expect(row.locator('input.waiting-input')).toHaveValue('Bob');

  await expectInList(request, 'waiting', (t) => t.title === title && t.waitingOn === 'Bob');
});

test('Next moves a waiting task out of the bucket and drops the blocker', async ({
  page,
  request,
}) => {
  const title = `dash clear waiting ${Date.now()}`;
  await seed.waiting(request, title, 'Alice');

  await page.goto('/dashboard.html');
  await chip(page, 'Waiting').click();
  const row = drow(page, title);
  await row.locator('button.menu-toggle').click();
  // Labelled "Next" here as on every other screen — the menu does not rename
  // itself for the row's current bucket, even though on a waiting row this is
  // the action that unblocks it.
  await row.getByRole('button', { name: 'Next' }).click();

  // UI: the task leaves the Waiting list.
  await expect(drow(page, title)).toHaveCount(0);
  // Store: in next, with no lingering blocker.
  await expectInList(request, 'next', (t) => t.title === title && !t.waitingOn);
});

// Drop is the destructive row action (Taskwarrior delete — recoverable until
// purge). The list pages have had it all along; the dashboard had no way to get
// rid of a task at all.
test('Drop removes the task from the list and the store', async ({ page, request }) => {
  const title = `dash drop ${Date.now()}`;
  await seed.next(request, title);

  await page.goto('/dashboard.html');
  const row = drow(page, title);
  await row.locator('button.menu-toggle').click();
  await row.getByRole('button', { name: 'Drop' }).click();

  await expect(drow(page, title)).toHaveCount(0);
  await expectNotInList(request, 'next', byTitle(title));
  await expectNotInList(request, 'all', byTitle(title));
});

// Deferred tasks are not `pending` in Taskwarrior, so before the Tickler chip
// existed they appeared nowhere on the dashboard — which is how a deferred task
// could be re-bucketed into invisibility unnoticed.
test('the Tickler chip lists deferred tasks', async ({ page, request }) => {
  const title = `dash tickler ${Date.now()}`;
  await seed.tickler(request, title, '2099-01-01');

  await page.goto('/dashboard.html');
  await expect(drow(page, title)).toHaveCount(0);

  await page.getByRole('button', { name: /^Tickler/ }).click();
  await expect(drow(page, title)).toBeVisible();
});

test('Next on a deferred task ends the deferral and surfaces it', async ({ page, request }) => {
  const title = `dash undefer ${Date.now()}`;
  await seed.tickler(request, title, '2099-01-01');

  await page.goto('/dashboard.html');
  await page.getByRole('button', { name: /^Tickler/ }).click();
  const row = drow(page, title);
  await row.locator('button.menu-toggle').click();
  await row.getByRole('button', { name: 'Next' }).click();

  // Leaves the tickler list...
  await expect(drow(page, title)).toHaveCount(0);
  // ...and is actually visible in next, not parked in limbo.
  await expectInList(request, 'next', byTitle(title));
});
