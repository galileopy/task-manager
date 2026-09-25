// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The reference bucket — a `+reference` task is a project's reference card: not
// work to do, but a holder for its links, paths and resume commands (in its
// annotations), which the project's action tasks point at via `gtdparent`.
//
// Before it was a state tag, classifyState fell through for a card and read it
// as inbox, so every card sat in the inbox waiting to be "clarified". Now it is
// the fifth GTD state: it replaces the other state tags, it is its own list on
// both transports, and it stays off every list of work — inbox, the dashboard's
// buckets, In progress, Ready and Today.
//
// It is NOT a parking tag: starting a card only starts the timer, it does not
// promote the card to next the way starting a someday task does.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

const WORK_BUCKETS = ['inbox', 'next', 'waiting', 'someday'];
const PAST_DUE = '2020-01-01';

describe('the reference bucket', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const card = async (description) =>
    (await ctx.mcp.addTask({ description, tags: ['reference'] })).uuid;
  const nextTask = async (description) =>
    (await ctx.mcp.addTask({ description, tags: ['next'] })).uuid;
  const storedTags = async (uuid) => [...((await ctx.mcp.getTask({ uuid }))[0].tags || [])].sort();
  const uuidsOf = (rows) => rows.map((t) => t.uuid ?? t.id);

  describe('filing a task as reference', () => {
    it('MCP clarify_task into reference replaces the inbox tag', async () => {
      const { uuid } = await ctx.mcp.capture('mcp clarify into reference');

      await ctx.mcp.clarify({ uuid, bucket: 'reference' });

      assert.deepEqual(await storedTags(uuid), ['reference']);
    });

    it('REST clarify into reference replaces the inbox tag', async () => {
      const { uuid } = await ctx.mcp.capture('rest clarify into reference');

      const res = await ctx.api.clarify({ uuid, bucket: 'reference' });

      assert.equal(res.status, 200);
      assert.equal(res.body.status, 'reference');
      assert.deepEqual(await storedTags(uuid), ['reference']);
    });

    it('REST PATCH status reference replaces the other state tag', async () => {
      const uuid = await nextTask('rest patch into reference');

      const res = await ctx.api.patchTask(uuid, { status: 'reference' });

      assert.equal(res.status, 200);
      assert.equal(res.body.status, 'reference');
      assert.deepEqual(await storedTags(uuid), ['reference']);
    });

    // The silent half of the old defect: PATCH skipped a status it had no tag
    // for and still answered 200, so the move looked saved.
    it('REST PATCH with an unknown status is refused rather than ignored', async () => {
      const uuid = await nextTask('rest patch unknown status');

      const res = await ctx.api.patchTask(uuid, { status: 'archive' });

      assert.equal(res.status, 400);
      assert.deepEqual(await storedTags(uuid), ['next']);
    });

    it('moving a card to next clears reference, on both transports', async () => {
      const viaRest = await card('rest card to next');
      const viaMcp = await card('mcp card to next');

      await ctx.api.patchTask(viaRest, { status: 'next' });
      await ctx.mcp.clarify({ uuid: viaMcp, bucket: 'next' });

      assert.deepEqual(await storedTags(viaRest), ['next']);
      assert.deepEqual(await storedTags(viaMcp), ['next']);
    });

    it('reopen_task can re-file a closed task as reference', async () => {
      const uuid = await nextTask('reopen into reference');
      await ctx.mcp.completeTask(uuid);

      const reopened = await ctx.mcp.reopenTask({ uuid, bucket: 'reference' });

      assert.equal(reopened.status, 'pending');
      assert.deepEqual([...reopened.tags].sort(), ['reference']);
    });
  });

  describe('reading the cards', () => {
    it('MCP list_reference returns the cards and no work', async () => {
      const cardUuid = await card('mcp listed card');
      const workUuid = await nextTask('mcp unlisted next');

      const rows = await ctx.mcp.listReference();

      assert.ok(uuidsOf(rows).includes(cardUuid), 'card listed');
      assert.equal(uuidsOf(rows).includes(workUuid), false, 'next task not listed');
    });

    it('REST GET /tasks/reference returns { count, items } of the cards and no work', async () => {
      const cardUuid = await card('rest listed card');
      const workUuid = await nextTask('rest unlisted next');

      const res = await ctx.api.reference();

      assert.equal(res.status, 200);
      assert.equal(res.body.count, 1);
      assert.deepEqual(uuidsOf(res.body.items), [cardUuid]);
      assert.equal(res.body.items[0].status, 'reference');
      assert.equal(uuidsOf(res.body.items).includes(workUuid), false);
    });

    it('the dashboard carries the cards in states.reference', async () => {
      const uuid = await card('dashboard card');

      const dash = (await ctx.api.dashboard()).body;

      assert.deepEqual(uuidsOf(dash.states.reference), [uuid]);
      assert.equal(dash.counts.reference, 1);
    });
  });

  describe('a card is not work', () => {
    it('is absent from list_inbox and GET /tasks/inbox', async () => {
      const uuid = await card('not an inbox item');

      const viaMcp = await ctx.mcp.listInbox({});
      const viaRest = (await ctx.api.inbox()).body;

      assert.equal(uuidsOf(viaMcp).includes(uuid), false);
      assert.equal(uuidsOf(viaRest.items).includes(uuid), false);
    });

    it('is absent from every dashboard work bucket', async () => {
      const uuid = await card('not a dashboard work row');

      const { states } = (await ctx.api.dashboard()).body;

      for (const bucket of WORK_BUCKETS) {
        assert.equal(uuidsOf(states[bucket]).includes(uuid), false, `absent from ${bucket}`);
      }
    });

    it('is absent from GET /tasks/ready and GET /tasks/today, even when overdue', async () => {
      const uuid = await card('not ready, not overdue');
      await ctx.api.patchTask(uuid, { dueAt: PAST_DUE });

      const ready = (await ctx.api.readyRecords()).body;
      const today = (await ctx.api.todayRecords()).body;

      assert.equal(uuidsOf(ready).includes(uuid), false, 'absent from ready');
      assert.equal(uuidsOf(today.ready).includes(uuid), false, 'absent from today.ready');
      assert.equal(uuidsOf(today.overdue).includes(uuid), false, 'absent from today.overdue');
      assert.equal(today.inboxCount, 0);
    });

    it('is absent from the weekly review current lists', async () => {
      const uuid = await card('not reviewed as work');

      const { report, current } = (await ctx.api.reviewsWeekly()).body;

      assert.equal(report.inboxCount, 0, 'not counted as unclarified');
      for (const list of ['nextActions', 'waiting', 'someday']) {
        assert.equal(uuidsOf(current[list]).includes(uuid), false, `absent from ${list}`);
      }
    });
  });

  describe('starting a card', () => {
    it('only starts the timer: the card stays reference and off In progress', async () => {
      const uuid = await card('started card');

      const started = await ctx.mcp.startTask(uuid);

      const dash = (await ctx.api.dashboard()).body;
      assert.ok(started.start, 'timer started');
      assert.deepEqual([...started.tags].sort(), ['reference']);
      assert.equal(uuidsOf(dash.inProgress.tasks).includes(uuid), false, 'not in progress');
      assert.ok(uuidsOf(dash.states.reference).includes(uuid), 'still a reference card');
    });

    it('a started card can still be completed', async () => {
      const uuid = await card('started card done');
      await ctx.mcp.startTask(uuid);

      const res = await ctx.api.done(uuid);

      assert.equal(res.status, 200);
      assert.equal((await ctx.mcp.getTask({ uuid }))[0].status, 'completed');
    });
  });
});
