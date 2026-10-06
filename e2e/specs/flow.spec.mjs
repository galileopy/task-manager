// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Flow board (Elm.Flow), read from GET /api/v1/flow: one column per flow stage,
// every stage shown even when empty, each staged ticket a tile in its stage's
// column. `?card=` narrows the board to one card's tickets.
//
// Dual assertion: UI (which column a tile sits in, its badge) AND store (the
// ticket's flowStage via GET /api/v1/tasks/:id).

import { test, expect } from '@playwright/test';
import { seed, resetStore, getTask, setFlowStage } from '../helpers/store.mjs';

test.beforeEach(async ({ request }) => {
  await resetStore(request);
});

const column = (page, stage) => page.locator(`.js-flow-column[data-stage="${stage}"]`);
const tile = (page, title) => page.locator('.js-flow-tile', { hasText: title });
// Merged tickets are completed, which resetStore leaves in place, so an earlier
// test's can still be on the board; a whole-board assertion reads open tiles only.
const openTitles = (page) => page.locator('.js-flow-tile:not(.is-done) .desc');

async function flowStages(request) {
  const res = await request.get('/api/v1/flow/stages');
  expect(res.ok()).toBeTruthy();
  return (await res.json()).stages;
}

async function stagedChild(request, title, cardId, stage) {
  const t = await seed.child(request, title, cardId);
  await setFlowStage(request, t.id, stage);
  return t;
}

test('every stage gets a column, and a staged ticket sits in its own', async ({ page, request }) => {
  const stamp = Date.now();
  const card = await seed.reference(request, `card ${stamp}`);
  const ticket = await stagedChild(request, `refined ${stamp}`, card.id, 'refined');

  await page.goto('/flow.html');

  await expect(page.locator('.js-flow-stage')).toHaveText(await flowStages(request));
  await expect(column(page, 'refined').locator('.js-flow-tile .desc')).toHaveText([ticket.title]);
  await expect(column(page, 'refined').locator('.js-flow-count')).toHaveText('1');
  await expect(column(page, 'queued').locator('.js-flow-tile')).toHaveCount(0);
  // The tile links back to the card it belongs to.
  await expect(tile(page, ticket.title).locator('.js-flow-card')).toHaveAttribute('href', `/card.html?id=${card.id}`);
});

test('a ticket waiting on someone other than its stage default shows as blocked', async ({ page, request }) => {
  const stamp = Date.now();
  const card = await seed.reference(request, `card ${stamp}`);
  const blocked = await stagedChild(request, `blocked ${stamp}`, card.id, 'dispatched');
  const onAgent = await stagedChild(request, `on agent ${stamp}`, card.id, 'dispatched');
  const patched = await request.patch(`/api/v1/tasks/${blocked.id}`, { data: { status: 'waiting', waitingOn: 'galileo' } });
  expect(patched.ok()).toBeTruthy();

  await page.goto('/flow.html');

  await expect(tile(page, blocked.title).locator('.js-flow-blocked')).toHaveText('Blocked on galileo');
  // Dispatched waits on the agent by default — that is not a block.
  await expect(tile(page, onAgent.title).locator('.js-flow-blocked')).toHaveCount(0);
});

test('Advance moves a ticket to the next column, and the store follows', async ({ page, request }) => {
  const stamp = Date.now();
  const card = await seed.reference(request, `card ${stamp}`);
  const ticket = await stagedChild(request, `advance ${stamp}`, card.id, 'refined');

  await page.goto('/flow.html');
  await tile(page, ticket.title).getByRole('button', { name: 'Advance to dispatched' }).click();

  // UI: the tile left refined for dispatched.
  await expect(column(page, 'dispatched').locator('.js-flow-tile .desc')).toHaveText([ticket.title]);
  await expect(column(page, 'refined').locator('.js-flow-tile')).toHaveCount(0);
  // Store: the new stage, filed in the bucket it implies.
  const stored = await getTask(request, ticket.id);
  expect(stored.flowStage).toBe('dispatched');
  expect(stored.status).toBe('waiting');
});

test('the card filter narrows the board and is kept in the querystring', async ({ page, request }) => {
  const stamp = Date.now();
  const cardA = await seed.reference(request, `card A ${stamp}`);
  const cardB = await seed.reference(request, `card B ${stamp}`);
  const onA = await stagedChild(request, `on A ${stamp}`, cardA.id, 'queued');
  const onB = await stagedChild(request, `on B ${stamp}`, cardB.id, 'refined');

  await page.goto('/flow.html');
  await expect(openTitles(page)).toHaveText([onA.title, onB.title]);

  await page.getByLabel('card').selectOption(cardB.id);

  await expect(openTitles(page)).toHaveText([onB.title]);
  await expect(page).toHaveURL(`/flow.html?card=${cardB.id}`);
  // Every stage still has its column while narrowed.
  await expect(page.locator('.js-flow-stage')).toHaveText(await flowStages(request));

  // A reload reopens the same narrowed board.
  await page.reload();
  await expect(openTitles(page)).toHaveText([onB.title]);
});

test('a merged ticket stays on the board as done, with nothing left to advance', async ({ page, request }) => {
  const stamp = Date.now();
  const card = await seed.reference(request, `card ${stamp}`);
  const ticket = await stagedChild(request, `shipped ${stamp}`, card.id, 'merged');

  await page.goto('/flow.html');

  await expect(column(page, 'merged').locator('.js-flow-tile.is-done', { hasText: ticket.title })).toBeVisible();
  await expect(tile(page, ticket.title).locator('.js-flow-advance')).toHaveCount(0);
  expect((await getTask(request, ticket.id)).status).toBe('done');
});
