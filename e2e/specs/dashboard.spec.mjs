// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Dashboard page (Elm.Dashboard) — the homepage. `GET /api/v1/dashboard`
// returns a pre-built view model: in-progress (started) tasks pinned on top,
// then one filterable list driven by a single-select state chip
// (next|inbox|waiting|someday), a project scope, a tag filter, and a sort
// (rank|due|project|urgency; moves and paging live in dashboard-order.spec).
// The project scope (Only / Hide per project, subprojects included) is one
// choice for the whole dashboard: it narrows every bucket and chip count at
// once. Tag, sort and search are per-chip: each chip keeps its own, so
// switching chips and coming back restores them. Nothing is persisted (no
// querystring, no storage) — a reload opens on the default chip with filters
// cleared. "Reset" clears the active chip's filters; "Show all" clears the scope.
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

// The project scope: one Only/Hide choice per project, shared by every chip.
const scopePanel = (page) => page.locator('details.project-scope');
// The panel's own summary; its folded "more" section has one too.
const scopeSummary = (page) => scopePanel(page).locator(':scope > summary');
const scopeRow = (page, project) => scopePanel(page).locator(`[data-project="${project}"]`);

// Elm renders the open state a frame after the click, so wait for it before
// the next read — a second click on a still-closed panel would toggle it shut.
async function openScope(page) {
  const panel = scopePanel(page);
  const isOpen = () => panel.evaluate((el) => el.open);
  if (!(await isOpen())) await scopeSummary(page).click();
  await expect.poll(isOpen).toBe(true);
}

async function scopeProject(page, project, choice) {
  await openScope(page);
  await scopeRow(page, project).getByRole('button', { name: choice }).click();
}

// Two projects with one next and one someday task each.
async function seedTwoProjects(request, label) {
  const stamp = Date.now();
  const a = `dash${label}a-${stamp}`;
  const b = `dash${label}b-${stamp}`;
  await createProject(request, a, 'ship it');
  await createProject(request, b, 'ship it');
  const titles = {
    nextA: `dash ${label} next a ${stamp}`,
    nextB: `dash ${label} next b ${stamp}`,
    somedayA: `dash ${label} someday a ${stamp}`,
    somedayB: `dash ${label} someday b ${stamp}`,
  };
  await seed.projectTask(request, titles.nextA, a);
  await seed.projectTask(request, titles.nextB, b);
  for (const [title, project] of [[titles.somedayA, a], [titles.somedayB, b]]) {
    const t = await seed.projectTask(request, title, project);
    const res = await request.patch(`/api/v1/tasks/${t.id}`, { data: { status: 'someday' } });
    expect(res.ok(), `someday ${t.id} -> ${res.status()}`).toBeTruthy();
  }
  return { a, b, titles };
}

test('Only a project narrows every bucket and its chip count', async ({ page, request }) => {
  const { a, titles } = await seedTwoProjects(request, 'only');

  await page.goto('/dashboard.html');
  await expect(chip(page, 'Next').locator('.count')).toHaveText('2');

  await scopeProject(page, a, 'Only');

  await expect(drow(page, titles.nextA)).toBeVisible();
  await expect(drow(page, titles.nextB)).toHaveCount(0);
  await expect(chip(page, 'Next').locator('.count')).toHaveText('1');
  await expect(chip(page, 'Someday').locator('.count')).toHaveText('1');
  await chip(page, 'Someday').click();
  await expect(drow(page, titles.somedayA)).toBeVisible();
  await expect(drow(page, titles.somedayB)).toHaveCount(0);
});

test('Hide a project drops it from every bucket', async ({ page, request }) => {
  const { b, titles } = await seedTwoProjects(request, 'hide');

  await page.goto('/dashboard.html');
  await scopeProject(page, b, 'Hide');

  await expect(drow(page, titles.nextA)).toBeVisible();
  await expect(drow(page, titles.nextB)).toHaveCount(0);
  await expect(scopeSummary(page)).toContainText(`hiding ${b}`);
  await chip(page, 'Someday').click();
  await expect(drow(page, titles.somedayA)).toBeVisible();
  await expect(drow(page, titles.somedayB)).toHaveCount(0);
  await expect(chip(page, 'Next').locator('.count')).toHaveText('1');
});

test('Hide a project also hides its subprojects', async ({ page, request }) => {
  const stamp = Date.now();
  const parent = `dashparent-${stamp}`;
  const child = `${parent}.child`;
  const inChild = `dash subproject ${stamp}`;
  const other = `dash other ${stamp}`;
  await createProject(request, parent, 'ship it');
  await seed.projectTask(request, `dash parent ${stamp}`, parent);
  await seed.projectTask(request, inChild, child);
  await seed.next(request, other);

  await page.goto('/dashboard.html');
  await scopeProject(page, parent, 'Hide');

  await expect(drow(page, inChild)).toHaveCount(0);
  await expect(drow(page, other)).toBeVisible();
});

test('the scope offers projects from every bucket, and Show all clears it', async ({
  page,
  request,
}) => {
  const { a, b, titles } = await seedTwoProjects(request, 'clear');
  const somedayOnly = `dashsomedayonly-${Date.now()}`;
  await createProject(request, somedayOnly, 'ship it');
  const t = await seed.projectTask(request, `dash someday only ${Date.now()}`, somedayOnly);
  await request.patch(`/api/v1/tasks/${t.id}`, { data: { status: 'someday' } });

  await page.goto('/dashboard.html');
  await openScope(page);
  await expect(scopeRow(page, somedayOnly)).toHaveCount(1);

  await scopeProject(page, a, 'Only');
  await expect(drow(page, titles.nextB)).toHaveCount(0);
  await scopePanel(page).getByRole('button', { name: 'Show all' }).click();

  await expect(drow(page, titles.nextA)).toBeVisible();
  await expect(drow(page, titles.nextB)).toBeVisible();
  await expect(scopeRow(page, b).getByRole('button', { name: 'Only' })).toHaveAttribute('aria-pressed', 'false');
});

const scopeHere = (page) => scopePanel(page).locator('[data-scope-group="here"]');
const scopeOthers = (page) => scopePanel(page).locator('details.scope-others');

async function seedSomedayOnlyProject(request) {
  const project = `dashsomeday-${Date.now()}`;
  await createProject(request, project, 'ship it');
  await seed.projectSomeday(request, `dash someday only ${Date.now()}`, project);
  return project;
}

test('the scope lists the projects in the current list first, the rest folded away', async ({ page, request }) => {
  const { a } = await seedTwoProjects(request, 'here');
  const somedayOnly = await seedSomedayOnlyProject(request);

  await page.goto('/dashboard.html');
  await openScope(page);

  await expect(scopeHere(page).locator(`[data-project="${a}"]`)).toHaveText(new RegExp(`^${a}1Only`));
  await expect(scopeHere(page).locator(`[data-project="${somedayOnly}"]`)).toHaveCount(0);
  await expect(scopeOthers(page).locator(`[data-project="${somedayOnly}"]`)).toHaveCount(1);
  await expect.poll(() => scopeOthers(page).evaluate((el) => el.open)).toBe(false);
});

test('the scope regroups when the chip changes', async ({ page, request }) => {
  await seedTwoProjects(request, 'regroup');
  const somedayOnly = await seedSomedayOnlyProject(request);

  await page.goto('/dashboard.html');
  await chip(page, 'Someday').click();
  await openScope(page);

  await expect(scopeHere(page).locator(`[data-project="${somedayOnly}"]`)).toHaveCount(1);
});

test('a project marked in the scope stays in the first group', async ({ page, request }) => {
  const { a } = await seedTwoProjects(request, 'marked');

  await page.goto('/dashboard.html');
  await scopeProject(page, a, 'Hide');
  await chip(page, 'Inbox').click();
  await openScope(page);

  await expect(scopeHere(page).locator(`[data-project="${a}"]`).getByRole('button', { name: 'Hide' }))
    .toHaveAttribute('aria-pressed', 'true');
});

test('the scope panel closes on a click outside or Escape, and stays open for its own toggles', async ({
  page,
  request,
}) => {
  const { a } = await seedTwoProjects(request, 'close');
  await page.goto('/dashboard.html');
  const isOpen = () => scopePanel(page).evaluate((el) => el.open);

  await scopeProject(page, a, 'Only');
  expect(await isOpen()).toBe(true);

  await page.locator('h2', { hasText: 'Catalog' }).click();
  await expect.poll(isOpen).toBe(false);

  await openScope(page);
  await page.keyboard.press('Escape');
  await expect.poll(isOpen).toBe(false);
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
  const match = `dash keep match ${stamp}`;
  const other = `dash keep other ${stamp}`;
  await seed.next(request, match);
  await seed.next(request, other);
  await seed.someday(request, `dash keep someday ${stamp}`);

  await page.goto('/dashboard.html');
  const search = page.locator('label', { hasText: 'search' }).locator('input');

  // Filter the Next chip by search.
  await search.fill('keep match');
  await expect(drow(page, match)).toBeVisible();
  await expect(drow(page, other)).toHaveCount(0);

  // Switch to Someday and back to Next: the Next chip's search survives.
  await chip(page, 'Someday').click();
  await expect(search).toHaveValue('');
  await chip(page, 'Next').click();
  await expect(search).toHaveValue('keep match');
  await expect(drow(page, other)).toHaveCount(0);
});

test('Reset clears the active chip back to defaults', async ({ page, request }) => {
  const stamp = Date.now();
  const match = `dash reset match ${stamp}`;
  const other = `dash reset other ${stamp}`;
  await seed.next(request, match);
  await seed.next(request, other);

  await page.goto('/dashboard.html');
  const reset = page.locator('button', { hasText: 'Reset' });
  const search = page.locator('label', { hasText: 'search' }).locator('input');

  // Nothing filtered yet: Reset is disabled.
  await expect(reset).toBeDisabled();

  await search.fill('reset match');
  await expect(drow(page, other)).toHaveCount(0);
  await expect(reset).toBeEnabled();

  await reset.click();
  await expect(reset).toBeDisabled();
  await expect(drow(page, match)).toBeVisible();
  await expect(drow(page, other)).toBeVisible();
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
