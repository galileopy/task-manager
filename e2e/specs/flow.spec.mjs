// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Flow board (Elm.Flow), read from GET /api/v1/flow: one project's board per
// `?project=`, one group of rows per flow stage in a single column, every stage
// shown even when empty.
//
// Dual assertion: UI (which stage group a row sits in, its badge) AND store (the
// ticket's flowStage via GET /api/v1/tasks/:id).

import { test, expect } from '@playwright/test';
import { seed, resetStore, getTask, setFlowStage, annotate } from '../helpers/store.mjs';

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

const group = (page, stage) => page.locator(`.js-flow-group[data-stage="${stage}"]`);
const row = (page, title) => page.locator('.js-flow-row', { hasText: title });
const titles = (page) => page.locator('.js-flow-row .desc');
const boardOf = (project) => `/flow.html?project=${project}`;
const listAdjacentPairs = (items) => items.slice(0, -1).map((item, i) => [item, items[i + 1]]);
const viewButton = (page, name) => page.locator('.js-flow-view').getByRole('button', { name });
const views = [{ name: 'List', query: '' }, { name: 'Swimlanes', query: '&view=lanes' }];

function readGroupBoxes(page) {
  return page.locator('.js-flow-group').evaluateAll((groups) =>
    groups.map((g) => g.getBoundingClientRect()).map(({ left, top, bottom, width }) => ({ left, top, bottom, width })));
}

async function flowStages(request) {
  const res = await request.get('/api/v1/flow/stages');
  expect(res.ok()).toBeTruthy();
  return (await res.json()).stages;
}

// Files the ticket under the project before staging it, since a merged ticket is completed.
async function stagedChild(request, title, cardId, project, stage) {
  const t = await seed.child(request, title, cardId);
  const patched = await request.patch(`/api/v1/tasks/${t.id}`, { data: { projectId: project } });
  expect(patched.ok()).toBeTruthy();
  await setFlowStage(request, t.id, stage);
  return t;
}

test('every stage gets a group, and a staged ticket is a row in its own', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `card ${stamp}`, project);
  const ticket = await stagedChild(request, `refined ${stamp}`, card.id, project, 'refined');

  await page.goto(boardOf(project));
  const stages = await flowStages(request);

  await expect(page.locator('.js-flow-title')).toHaveText(project);
  await expect(page.locator('.js-flow-stage')).toHaveText(stages);
  await expect(group(page, 'refined').locator('.js-flow-row .desc')).toHaveText([ticket.title]);
  await expect(group(page, 'refined').locator('.js-flow-count')).toHaveText('1');
  await expect(group(page, 'queued').locator('.js-flow-row')).toHaveCount(0);
  // The row links back to the card it belongs to.
  await expect(row(page, ticket.title).locator('.js-flow-card')).toHaveAttribute('href', `/card.html?id=${card.id}`);
});

test('at phone width a long card name fits the screen and the page does not scroll sideways', async ({ page, request }) => {
  // Arrange
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `a card whose name runs far longer than a phone screen is wide ${stamp}`, project);
  const ticket = await stagedChild(request, `a ticket whose title also runs longer than a phone screen ${stamp}`, card.id, project, 'queued');
  await page.setViewportSize({ width: 390, height: 900 });

  // Act
  await page.goto(boardOf(project));
  await row(page, ticket.title).waitFor();
  const viewport = page.viewportSize().width;
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  const picker = await page.locator('.toolbar select').boundingBox();

  // Assert
  expect(scrollWidth).toBeLessThanOrEqual(viewport);
  expect(picker.x + picker.width).toBeLessThanOrEqual(viewport);
});

test('the board is one column: stage groups stack in flow order, their tickets rows beneath', async ({ page, request }) => {
  // Arrange
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `card ${stamp}`, project);
  const first = await stagedChild(request, `first ${stamp}`, card.id, project, 'queued');
  const second = await stagedChild(request, `second ${stamp}`, card.id, project, 'queued');
  const later = await stagedChild(request, `later ${stamp}`, card.id, project, 'dispatched');

  // Act
  await page.goto(boardOf(project));
  await row(page, later.title).waitFor();
  const groupBoxes = await readGroupBoxes(page);
  const [upper, lower] = [await row(page, first.title).boundingBox(), await row(page, second.title).boundingBox()]
    .sort((a, b) => a.y - b.y);

  // Assert
  for (const [above, below] of listAdjacentPairs(groupBoxes)) {
    expect(below.left).toBe(above.left);
    expect(below.width).toBe(above.width);
    expect(below.top).toBeGreaterThanOrEqual(above.bottom - 1);
  }
  // Rows of one stage share its left edge and never sit side by side.
  expect(lower.x).toBe(upper.x);
  expect(lower.y).toBeGreaterThanOrEqual(upper.y + upper.height - 1);
});

test('without a project the page lists the projects with open flow work and their ticket counts', async ({ page, request }) => {
  const stamp = Date.now();
  const alpha = `alpha${stamp}`;
  const beta = `beta${stamp}`;
  const card = await seed.reference(request, `card ${stamp}`);
  await stagedChild(request, `on alpha ${stamp}`, card.id, alpha, 'refined');
  await stagedChild(request, `on beta ${stamp}`, card.id, beta, 'queued');
  await stagedChild(request, `dispatched beta ${stamp}`, card.id, beta, 'dispatched');

  await page.goto('/flow.html');

  await expect(page.locator('.js-flow-project')).toHaveText([alpha, beta]);
  await expect(page.locator('.js-flow-projects li')).toHaveText([`${alpha} 1 ticket`, `${beta} 2 tickets`]);
  await expect(page.locator('.js-flow-board')).toHaveCount(0);
});

test('a listed project opens its own board', async ({ page, request }) => {
  const stamp = Date.now();
  const alpha = `alpha${stamp}`;
  const beta = `beta${stamp}`;
  const card = await seed.reference(request, `card ${stamp}`);
  const onAlpha = await stagedChild(request, `on alpha ${stamp}`, card.id, alpha, 'refined');
  await stagedChild(request, `on beta ${stamp}`, card.id, beta, 'queued');

  await page.goto('/flow.html');
  await page.locator('.js-flow-project', { hasText: alpha }).click();

  await expect(page).toHaveURL(boardOf(alpha));
  await expect(titles(page)).toHaveText([onAlpha.title]);
});

test('All projects leads from a board back to the list', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `card ${stamp}`, project);
  await stagedChild(request, `staged ${stamp}`, card.id, project, 'refined');

  await page.goto(boardOf(project));
  await page.locator('.js-flow-all-projects').click();

  await expect(page).toHaveURL('/flow.html');
  await expect(page.locator('.js-flow-project')).toHaveText([project]);
});

test('a project page links to its flow board', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const ticket = await seed.projectTask(request, `staged ${stamp}`, project);
  await setFlowStage(request, ticket.id, 'refined');

  await page.goto(`/project.html?project=${project}`);
  await page.locator('.js-project-flow').click();

  await expect(page).toHaveURL(boardOf(project));
  await expect(titles(page)).toHaveText([ticket.title]);
});

test('a ticket waiting on someone other than its stage default shows as blocked', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `card ${stamp}`, project);
  const blocked = await stagedChild(request, `blocked ${stamp}`, card.id, project, 'dispatched');
  const onAgent = await stagedChild(request, `on agent ${stamp}`, card.id, project, 'dispatched');
  const patched = await request.patch(`/api/v1/tasks/${blocked.id}`, { data: { status: 'waiting', waitingOn: 'galileo' } });
  expect(patched.ok()).toBeTruthy();

  await page.goto(boardOf(project));

  await expect(row(page, blocked.title).locator('.js-flow-blocked')).toHaveText('Blocked on galileo');
  // Dispatched waits on the agent by default — that is not a block.
  await expect(row(page, onAgent.title).locator('.js-flow-blocked')).toHaveCount(0);
});

for (const { name, query } of views) {
  test(`Advance in ${name} moves a ticket to the next stage, and the store follows`, async ({ page, request }) => {
    const stamp = Date.now();
    const project = `flow${stamp}`;
    const card = await seed.projectReference(request, `card ${stamp}`, project);
    const ticket = await stagedChild(request, `advance ${stamp}`, card.id, project, 'refined');

    await page.goto(`${boardOf(project)}${query}`);
    await row(page, ticket.title).getByRole('button', { name: 'Advance to dispatched' }).click();

    // UI: the row left refined for dispatched, and the view stayed.
    await expect(group(page, 'dispatched').locator('.js-flow-row .desc')).toHaveText([ticket.title]);
    await expect(group(page, 'refined').locator('.js-flow-row')).toHaveCount(0);
    await expect(page).toHaveURL(`${boardOf(project)}${query}`);
    // Store: the new stage, filed in the bucket it implies.
    const stored = await getTask(request, ticket.id);
    expect(stored.flowStage).toBe('dispatched');
    expect(stored.status).toBe('waiting');
  });
}

test('Swimlanes lays the stages side by side, and the choice is kept in the querystring', async ({ page, request }) => {
  // Arrange
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `card ${stamp}`, project);
  const ticket = await stagedChild(request, `lane ${stamp}`, card.id, project, 'refined');
  await page.goto(boardOf(project));

  // Act
  await viewButton(page, 'Swimlanes').click();
  await row(page, ticket.title).waitFor();
  const groupBoxes = await readGroupBoxes(page);

  // Assert
  await expect(page).toHaveURL(`${boardOf(project)}&view=lanes`);
  await expect(viewButton(page, 'Swimlanes')).toHaveAttribute('aria-pressed', 'true');
  await expect(viewButton(page, 'List')).toHaveAttribute('aria-pressed', 'false');
  for (const [left, right] of listAdjacentPairs(groupBoxes)) {
    expect(right.top).toBe(left.top);
    expect(right.left).toBeGreaterThanOrEqual(left.left + left.width - 1);
  }
  await expect(group(page, 'refined').locator('.js-flow-row .desc')).toHaveText([ticket.title]);
  await expect(group(page, 'refined').locator('.js-flow-count')).toHaveText('1');
});

test('List on a swimlanes board goes back to one column and drops the view from the querystring', async ({ page, request }) => {
  // Arrange
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `card ${stamp}`, project);
  await stagedChild(request, `lane ${stamp}`, card.id, project, 'refined');
  await page.goto(`${boardOf(project)}&view=lanes`);

  // Act
  await viewButton(page, 'List').click();
  const groupBoxes = await readGroupBoxes(page);

  // Assert
  await expect(page).toHaveURL(boardOf(project));
  await expect(viewButton(page, 'List')).toHaveAttribute('aria-pressed', 'true');
  for (const [above, below] of listAdjacentPairs(groupBoxes)) {
    expect(below.left).toBe(above.left);
    expect(below.top).toBeGreaterThanOrEqual(above.bottom - 1);
  }
});

async function seedProjectWithTwoCards(request, stamp) {
  const project = `flow${stamp}`;
  const cardA = await seed.projectReference(request, `card A ${stamp}`, project);
  const cardB = await seed.projectReference(request, `card B ${stamp}`, project);
  const onA = await stagedChild(request, `on A ${stamp}`, cardA.id, project, 'queued');
  const onB = await stagedChild(request, `on B ${stamp}`, cardB.id, project, 'refined');
  return { project, cardA, cardB, onA, onB };
}

test('a project\'s board holds only its own tickets, and its card picker only its own cards', async ({ page, request }) => {
  const stamp = Date.now();
  const { project, onA, onB } = await seedProjectWithTwoCards(request, stamp);
  const cardOther = await seed.projectReference(request, `card other ${stamp}`, `other${stamp}`);
  await stagedChild(request, `elsewhere ${stamp}`, cardOther.id, `other${stamp}`, 'queued');

  await page.goto(boardOf(project));

  await expect(titles(page)).toHaveText([onA.title, onB.title]);
  await expect(page.getByLabel('card').locator('option')).toHaveText(['All cards', `card A ${stamp} (1)`, `card B ${stamp} (1)`]);
});

for (const { name, query } of views) {
  test(`the card filter narrows the board in ${name} and is kept in the querystring with the view`, async ({ page, request }) => {
    const { project, cardB, onB } = await seedProjectWithTwoCards(request, Date.now());

    await page.goto(`${boardOf(project)}${query}`);
    await page.getByLabel('card').selectOption(cardB.id);

    await expect(titles(page)).toHaveText([onB.title]);
    await expect(page).toHaveURL(`${boardOf(project)}&card=${cardB.id}${query}`);
    await expect(viewButton(page, name)).toHaveAttribute('aria-pressed', 'true');
  });
}

test('a board opened with a card in the querystring is narrowed, every stage still having its group', async ({ page, request }) => {
  const { project, cardB, onB } = await seedProjectWithTwoCards(request, Date.now());

  await page.goto(`${boardOf(project)}&card=${cardB.id}`);
  const stages = await flowStages(request);

  await expect(titles(page)).toHaveText([onB.title]);
  await expect(page.locator('.js-flow-stage')).toHaveText(stages);
});

test('a merged ticket stays on the board as done, with nothing left to advance', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `card ${stamp}`, project);
  const ticket = await stagedChild(request, `shipped ${stamp}`, card.id, project, 'merged');

  await page.goto(boardOf(project));
  const stored = await getTask(request, ticket.id);

  await expect(group(page, 'merged').locator('.js-flow-row.is-done', { hasText: ticket.title })).toBeVisible();
  await expect(row(page, ticket.title).locator('.js-flow-advance')).toHaveCount(0);
  expect(stored.status).toBe('done');
});

test('the board header shows the project\'s progress by stage, flagging a task with no stage', async ({ page, request }) => {
  // Arrange
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `card ${stamp}`, project);
  await stagedChild(request, `shipped ${stamp}`, card.id, project, 'merged');
  const working = await stagedChild(request, `working ${stamp}`, card.id, project, 'dispatched');
  const unstaged = await seed.projectTask(request, `never staged ${stamp}`, project);

  // Act
  await page.goto(boardOf(project));
  const header = page.locator('.js-flow-progress');
  const dispatched = header.locator('.js-flow-progress-stage[data-stage="dispatched"]');
  await dispatched.click();

  // Assert
  await expect(header.locator('.js-flow-progress-summary')).toHaveText('1 of 3 merged (33%)');
  await expect(header.locator('.js-flow-segment')).toHaveCount(3);
  await expect(header.locator('.js-flow-segment[data-stage="dispatched"]')).toHaveCount(1);
  await expect(header.locator('.js-flow-segment.is-unstaged')).toHaveCount(1);
  await expect(dispatched.locator('.js-flow-progress-count')).toHaveText('1');
  await expect(header.locator('.js-flow-progress-tickets li')).toHaveText([`${working.id.slice(0, 8)} ${working.title}`]);
  await expect(header.locator('.js-flow-unstaged li')).toHaveText([`${unstaged.id.slice(0, 8)} ${unstaged.title}`]);
});

test('the project list carries no progress header', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `card ${stamp}`, project);
  await stagedChild(request, `refined ${stamp}`, card.id, project, 'refined');

  await page.goto('/flow.html');

  await expect(page.locator('.js-flow-project')).toHaveText([project]);
  await expect(page.locator('.js-flow-progress')).toHaveCount(0);
});

// e2e/start-test-server.mjs answers these two MRs through a fake glab.
test('a ticket in the header links its MR with the approvals GitLab still wants', async ({ page, request }) => {
  // Arrange
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `card ${stamp}`, project);
  const waiting = await stagedChild(request, `waiting ${stamp}`, card.id, project, 'in-review');
  const approved = await stagedChild(request, `approved ${stamp}`, card.id, project, 'in-review');
  await annotate(request, waiting.id, 'https://gitlab.com/acme/app/-/merge_requests/7');
  await annotate(request, approved.id, 'https://gitlab.com/acme/app/-/merge_requests/8');

  // Act
  await page.goto(boardOf(project));
  await page.locator('.js-flow-progress-stage[data-stage="in-review"]').click();

  // Assert
  const entry = (title) => page.locator('.js-flow-progress-tickets li', { hasText: title });
  await expect(entry(waiting.title).locator('.js-flow-mr')).toHaveAttribute('href', 'https://gitlab.com/acme/app/-/merge_requests/7');
  await expect(entry(waiting.title).locator('.js-flow-approvals')).toHaveText('1 of 2 approvals left');
  await expect(entry(approved.title).locator('.js-flow-approvals')).toHaveText('approved');
});

const measureChipPlaces = (page) =>
  page.locator('.js-flow-progress-stage').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));

// The list opens below the chip row, never inside it, so no chip moves under
// the click that closes it.
test('a stage chip opens its ticket list below the row, the chips staying put', async ({ page, request }) => {
  // Arrange
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `card ${stamp}`, project);
  for (const n of [1, 2, 3]) await stagedChild(request, `queued ${n} ${stamp}`, card.id, project, 'queued');
  await page.goto(boardOf(project));
  const queued = page.locator('.js-flow-progress-stage[data-stage="queued"]');
  await queued.waitFor();
  const placesBefore = await measureChipPlaces(page);

  // Act
  await queued.click();
  const tickets = page.locator('.js-flow-progress-tickets li');
  await tickets.nth(2).waitFor();
  const placesOpen = await measureChipPlaces(page);

  // Assert
  expect(placesOpen).toEqual(placesBefore);
  await expect(tickets).toHaveCount(3);
});

test('clicking an open stage chip closes its ticket list', async ({ page, request }) => {
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `card ${stamp}`, project);
  await stagedChild(request, `queued ${stamp}`, card.id, project, 'queued');
  await page.goto(boardOf(project));
  const queued = page.locator('.js-flow-progress-stage[data-stage="queued"]');
  await queued.click();
  await page.locator('.js-flow-progress-tickets').waitFor();

  await queued.click();

  await expect(page.locator('.js-flow-progress-tickets')).toHaveCount(0);
  await expect(queued).toHaveAttribute('aria-expanded', 'false');
});

test('a list group folds in place to its header, and the fold is kept in the querystring', async ({ page, request }) => {
  // Arrange
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `card ${stamp}`, project);
  const ticket = await stagedChild(request, `fold ${stamp}`, card.id, project, 'refined');
  await page.goto(boardOf(project));
  const fold = group(page, 'refined').locator('.js-flow-fold');

  // Act
  await fold.click();

  // Assert
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(row(page, ticket.title)).toHaveCount(0);
  await expect(group(page, 'refined').locator('.js-flow-count')).toHaveText('1');
  await expect(page).toHaveURL(`${boardOf(project)}&fold=refined`);
  await page.reload();
  await expect(group(page, 'refined').locator('.js-flow-fold')).toHaveAttribute('aria-expanded', 'false');

  await group(page, 'refined').locator('.js-flow-fold').click();
  await expect(row(page, ticket.title)).toBeVisible();
  await expect(page).toHaveURL(boardOf(project));
});

test('a minimized lane leaves the board for the dock, and the dock restores it', async ({ page, request }) => {
  // Arrange
  const stamp = Date.now();
  const project = `flow${stamp}`;
  const card = await seed.projectReference(request, `card ${stamp}`, project);
  const ticket = await stagedChild(request, `dock ${stamp}`, card.id, project, 'refined');
  await page.goto(`${boardOf(project)}&view=lanes`);
  await row(page, ticket.title).waitFor();
  const stages = await flowStages(request);
  const boardWidth = () => page.locator('.js-flow-board').evaluate((b) => b.scrollWidth);
  const widthBefore = await boardWidth();

  // Act
  await group(page, 'refined').locator('.js-flow-fold').click();

  // Assert
  const docked = page.locator('.js-flow-dock-stage[data-stage="refined"]');
  await expect(docked).toContainText('refined');
  await expect(docked.locator('.js-flow-count')).toHaveText('1');
  await expect(group(page, 'refined')).toHaveCount(0);
  await expect(page.locator('.js-flow-stage')).toHaveText(stages.filter((s) => s !== 'refined'));
  // The minimized lane's width is freed, not kept as an empty slot.
  expect(await boardWidth()).toBeLessThan(widthBefore);
  await expect(page).toHaveURL(`${boardOf(project)}&view=lanes&fold=refined`);

  await docked.click();
  await expect(page.locator('.js-flow-dock')).toHaveCount(0);
  await expect(group(page, 'refined').locator('.js-flow-row .desc')).toHaveText([ticket.title]);
  await expect(page).toHaveURL(`${boardOf(project)}&view=lanes`);
});

for (const { name, query } of views) {
  test(`a ticket's title in ${name} opens its own page, where its annotations are`, async ({ page, request }) => {
    const stamp = Date.now();
    const project = `flow${stamp}`;
    const card = await seed.projectReference(request, `card ${stamp}`, project);
    const ticket = await stagedChild(request, `annotated ${stamp}`, card.id, project, 'refined');
    await annotate(request, ticket.id, `note ${stamp}`);
    await page.goto(`${boardOf(project)}${query}`);

    await row(page, ticket.title).locator('.js-flow-ticket').click();

    await expect(page).toHaveURL(`/card.html?id=${ticket.id}`);
    await expect(page.locator('.js-card-title')).toHaveText(ticket.title);
    await expect(page.locator('.js-card-annotations')).toContainText(`note ${stamp}`);
  });
}
