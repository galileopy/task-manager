// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// A reference card's child tasks — the action tasks that point at the card
// through `gtdparent`. They form a chain, and each one's title carries its place
// in it as a `[n/N] ` prefix, so the list reads in chain order (not in the order
// the tasks happened to be created) and says how far the chain has got: done
// children stay on it and count towards the progress, dropped ones do not.
//
// Three readings share one service call (TaskService.children): the list_children
// tool, the record route GET /api/v1/tasks/:id/children, and the Card page's
// decorated view model GET /api/v1/card/:id.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { assertDecoratedRow } from './decorated-row-assertion.mjs';

const ABSENT = '00000000-0000-4000-8000-000000000000';

describe('a reference card\'s child tasks', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const card = async (description = 'the card') =>
    (await ctx.mcp.addTask({ description, tags: ['reference'] })).uuid;

  // Created in the order given, so a spec can create a chain out of order.
  const children = async (parent, descriptions) => {
    const uuids = [];
    for (const description of descriptions) {
      const { uuid } = await ctx.mcp.addTask({ description, tags: ['next'] });
      await ctx.mcp.modifyTask({ uuid, gtdparent: parent });
      uuids.push(uuid);
    }
    return uuids;
  };

  const descriptionsOf = (rows) => rows.map((t) => t.description);
  const titlesOf = (rows) => rows.map((t) => t.title);

  describe('chain order', () => {
    it('MCP list_children orders by the [n/N] prefix, not by creation', async () => {
      const parent = await card();
      await children(parent, ['[03/03] third', '[01/03] first', '[02/03] second']);

      const result = await ctx.mcp.listChildren({ uuid: parent });

      assert.equal(result.card.uuid, parent);
      assert.deepEqual(descriptionsOf(result.children), [
        '[01/03] first',
        '[02/03] second',
        '[03/03] third',
      ]);
      assert.deepEqual(result.progress, { done: 0, total: 3 });
    });

    it('REST GET /tasks/:id/children answers records in the same order, by a uuid prefix', async () => {
      const parent = await card();
      const [third, first, second] = await children(parent, ['[3/3] c', '[1/3] a', '[2/3] b']);

      const res = await ctx.api.children(parent.slice(0, 8));

      assert.equal(res.status, 200);
      assert.equal(res.body.card.id, parent);
      assert.deepEqual(res.body.children.map((t) => t.id), [first, second, third]);
      assert.deepEqual(res.body.progress, { done: 0, total: 3 });
    });

    it('unprefixed children come after the prefixed ones', async () => {
      const parent = await card();
      await children(parent, ['loose note', '[2/2] b', '[1/2] a']);

      const viaMcp = await ctx.mcp.listChildren({ uuid: parent });
      const viaRest = (await ctx.api.children(parent)).body;

      assert.deepEqual(descriptionsOf(viaMcp.children), ['[1/2] a', '[2/2] b', 'loose note']);
      assert.deepEqual(titlesOf(viaRest.children), ['[1/2] a', '[2/2] b', 'loose note']);
    });

    it('only this card\'s children are listed', async () => {
      const parent = await card('this card');
      const other = await card('other card');
      await children(parent, ['[1/1] mine']);
      await children(other, ['[1/1] theirs']);

      const result = await ctx.mcp.listChildren({ uuid: parent });

      assert.deepEqual(descriptionsOf(result.children), ['[1/1] mine']);
    });
  });

  describe('progress', () => {
    it('a completed child stays listed and counts as done; a dropped one is gone', async () => {
      const parent = await card();
      const [first, second, third] = await children(parent, ['[1/3] a', '[2/3] b', '[3/3] c']);
      await ctx.mcp.completeTask(first);
      await ctx.mcp.deleteTask(third);

      const viaMcp = await ctx.mcp.listChildren({ uuid: parent });
      const viaRest = (await ctx.api.children(parent)).body;

      assert.deepEqual(viaMcp.children.map((t) => t.uuid), [first, second]);
      assert.equal(viaMcp.children[0].status, 'completed');
      assert.deepEqual(viaMcp.progress, { done: 1, total: 2 });
      assert.deepEqual(viaRest.children.map((t) => t.id), [first, second]);
      assert.equal(viaRest.children[0].status, 'done');
      assert.deepEqual(viaRest.progress, { done: 1, total: 2 });
    });

    // A future `wait` moves a child to Taskwarrior's `waiting` status, out of the
    // pending export — but it is still a step of the chain, and dropping it
    // made the total lie about how far the chain had got.
    it('a child parked in the tickler stays in the chain', async () => {
      const parent = await card();
      const [first, second] = await children(parent, ['[1/2] a', '[2/2] b']);
      await ctx.mcp.setTickler(second, '2099-01-01');

      const viaMcp = await ctx.mcp.listChildren({ uuid: parent });

      assert.deepEqual(viaMcp.children.map((t) => t.uuid), [first, second]);
      assert.deepEqual(viaMcp.progress, { done: 0, total: 2 });
    });

    it('a task with no children answers an empty chain at 0 / 0', async () => {
      const parent = await card('childless');

      const viaMcp = await ctx.mcp.listChildren({ uuid: parent });
      const viaRest = (await ctx.api.children(parent)).body;

      assert.deepEqual(viaMcp.children, []);
      assert.deepEqual(viaMcp.progress, { done: 0, total: 0 });
      assert.deepEqual(viaRest.children, []);
      assert.deepEqual(viaRest.progress, { done: 0, total: 0 });
    });
  });

  describe('an unknown card', () => {
    it('REST answers 404', async () => {
      const res = await ctx.api.children(ABSENT);

      assert.equal(res.status, 404);
    });

    it('MCP reports it as an error', async () => {
      const res = await ctx.mcp.listChildrenExpectingError({ uuid: ABSENT });

      assert.equal(res.isError, true);
    });

    it('input that is not uuid-shaped is an unknown card, not a filter', async () => {
      await card('a card that project:x must not reach');

      const res = await ctx.api.children('project:x');

      assert.equal(res.status, 404);
    });
  });

  describe('MCP shaping', () => {
    it('fields projects the card and each child down, keeping uuid', async () => {
      const parent = await card();
      await children(parent, ['[1/1] only']);

      const result = await ctx.mcp.listChildren({ uuid: parent, fields: ['description'] });

      assert.deepEqual(Object.keys(result.card).sort(), ['description', 'uuid']);
      assert.deepEqual(Object.keys(result.children[0]).sort(), ['description', 'uuid']);
    });

    it('carries no positional integer id', async () => {
      const parent = await card();
      await children(parent, ['[1/1] only']);

      const result = await ctx.mcp.listChildren({ uuid: parent });

      assert.equal('id' in result.card, false);
      assert.equal('id' in result.children[0], false);
    });
  });

  describe('the Card page view model (GET /api/v1/card/:id)', () => {
    it('answers the card and its children as decorated rows in chain order', async () => {
      const parent = await card('decorated card');
      await ctx.mcp.annotateTask(parent, 'https://example.com/runbook');
      const [second, first] = await children(parent, ['[2/2] b', '[1/2] a']);
      await ctx.mcp.completeTask(first);

      const res = await ctx.api.cardView(parent);

      assert.equal(res.status, 200);
      assertDecoratedRow(res.body.card);
      assert.equal(res.body.card.uuid, parent);
      assert.match(res.body.card.annotations[0], /<a href="https:\/\/example\.com\/runbook">/);
      assert.deepEqual(res.body.tasks.map((t) => t.uuid), [first, second]);
      res.body.tasks.forEach(assertDecoratedRow);
      assert.deepEqual(res.body.progress, { done: 1, total: 2 });
    });

    it('marks a completed child as done and leaves a pending one open', async () => {
      const parent = await card();
      const [first] = await children(parent, ['[1/2] a', '[2/2] b']);
      await ctx.mcp.completeTask(first);

      const [done, open] = (await ctx.api.cardView(parent)).body.tasks;

      assert.ok(done.doneISO, 'the completed row carries its close date');
      assert.match(done.cardClass, /\bdone\b/);
      assert.equal(open.doneISO, null);
      assert.doesNotMatch(open.cardClass, /\bdone\b/);
    });

    // The page groups the chain by stage, so it needs the stage order — from
    // the model, never a copy of its own.
    it('carries the ordered flow stages and each row\'s flowStage', async () => {
      const parent = await card();
      const [staged] = await children(parent, ['[1/2] a', '[2/2] b']);
      await ctx.mcp.setFlowstage({ uuid: staged, stage: 'dispatched' });

      const body = (await ctx.api.cardView(parent)).body;

      assert.deepEqual(body.flowStages, (await ctx.mcp.listFlowStages()).stages);
      assert.deepEqual(body.tasks.map((t) => t.flowStage), ['dispatched', null]);
    });

    it('answers 404 for an unknown card', async () => {
      const res = await ctx.api.cardView(ABSENT);

      assert.equal(res.status, 404);
    });
  });
});
