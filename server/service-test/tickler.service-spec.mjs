// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The tickler pair — two clear operations, both on both transports:
//   add_tickler : create a NEW task straight into the tickler (one call).
//   set_tickler : defer an EXISTING task into the tickler.
//
// Both are unbranded verbs, and each has exactly one REST twin:
// POST /tasks/tickler (add) and POST /tasks/:id/tickler (set).
//
// A tickler is a task parked with +tick and a future wait, so it leaves the
// pending set until the return date and shows only in the tickler list — never
// in the inbox. add_tickler is the capability that used to be missing: before
// it, a new deferred item meant capture-then-find-uuid-then-tickle.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

const FUTURE = '2099-01-01';
const PAST_WAKE = '2020-01-01';

describe('tickler: add a new one / set one on an existing task', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const ticklerIds = async () => (await ctx.api.tickler()).body.map((t) => t.id);
  const inboxIdsRest = async () => (await ctx.api.inbox()).body.items.map((t) => t.id);
  const inboxUuidsMcp = async () => (await ctx.mcp.listInbox()).map((t) => t.uuid);

  const assertIsTickler = (tw) => {
    assert.ok([...tw.tags].includes('tick'), 'carries +tick');
    assert.ok(tw.wait, 'wait date set');
  };

  const tagsOf = async (uuid) => {
    const rows = await ctx.mcp.listTasks({ status: 'all' });
    return rows.find((r) => r.uuid === uuid)?.tags || [];
  };

  // Where the dashboard would show a task, or nowhere.
  const bucketsOn = async (uuid) => {
    const dash = (await ctx.api.dashboard()).body;
    return Object.entries(dash.states)
      .filter(([, rows]) => rows.some((r) => r.uuid === uuid))
      .map(([bucket]) => bucket);
  };

  // --- add_tickler: a new task, deferred in one call --------------------------

  it('add_tickler creates a new deferred task, hidden from the inbox (MCP)', async () => {
    const t = await ctx.mcp.addTickler('renew passport', FUTURE);
    assert.equal(t.description, 'renew passport');
    assertIsTickler(t);

    assert.ok((await ticklerIds()).includes(t.uuid), 'shows in the tickler set');
    assert.equal((await inboxUuidsMcp()).includes(t.uuid), false, 'hidden from the MCP inbox');
    assert.equal((await inboxIdsRest()).includes(t.uuid), false, 'hidden from the REST inbox');
  });

  it('add_tickler creates a new deferred task (REST), and both transports agree', async () => {
    const res = await ctx.api.addTickler('pay insurance', FUTURE);
    assert.equal(res.status, 201);
    assert.ok(res.body.deferUntil, 'record carries a defer date');

    const id = res.body.id;
    assert.ok((await ticklerIds()).includes(id), 'shows in the tickler set');
    assert.equal((await inboxIdsRest()).includes(id), false, 'hidden from the inbox');
  });

  it('add_tickler rejects a bad date on both transports (and creates nothing)', async () => {
    const mcp = await ctx.mcp.addTicklerExpectingError('bad date item', 'not-a-date');
    assert.equal(mcp.isError, true);

    const rest = await ctx.api.addTickler('bad date item', 'not-a-date');
    assert.equal(rest.status, 400);

    // Neither attempt should have left an orphan task behind.
    assert.equal((await inboxIdsRest()).length, 0, 'no task created on a rejected date');
  });

  it('add_tickler rejects an empty description (REST)', async () => {
    const res = await ctx.api.addTickler('   ', FUTURE);
    assert.equal(res.status, 400);
  });

  // --- set_tickler: defer an existing task (the renamed verb) -----------------

  it('set_tickler defers an existing task, out of the inbox (MCP)', async () => {
    const cap = await ctx.mcp.capture('file taxes'); // arrives +in
    const done = await ctx.mcp.setTickler(cap.uuid, FUTURE);
    assertIsTickler(done);

    assert.ok((await ticklerIds()).includes(cap.uuid), 'moved into the tickler');
    assert.equal((await inboxUuidsMcp()).includes(cap.uuid), false, 'left the inbox');
  });

  // `+tick` is a deferral marker layered ON TOP of a bucket, not a competing
  // bucket of its own — the taskrc contract spells it that way, and
  // classifyState has no `tick` case at all. So a defer must leave the state tag
  // alone. Collapsing `+someday +tick` down to `[tick]` loses the only record of
  // which bucket the task came from, and the loss is silent until the date
  // arrives and the task wakes up somewhere it was never filed.
  it('set_tickler keeps the task’s bucket tag (MCP)', async () => {
    const cap = await ctx.mcp.capture('deferred someday item');
    await ctx.mcp.clarify({ uuid: cap.uuid, bucket: 'someday' });

    const done = await ctx.mcp.setTickler(cap.uuid, FUTURE);
    assertIsTickler(done);
    assert.ok([...done.tags].includes('someday'), `bucket kept, got ${JSON.stringify(done.tags)}`);
  });

  it('POST /tasks/:id/tickler keeps the task’s bucket tag (REST)', async () => {
    const cap = await ctx.mcp.capture('deferred someday item over rest');
    await ctx.mcp.clarify({ uuid: cap.uuid, bucket: 'someday' });

    const res = await ctx.api.setTickler(cap.uuid, FUTURE);
    assert.equal(res.status, 200);

    const tags = await tagsOf(cap.uuid);
    assert.ok(tags.includes('someday'), `bucket kept, got ${JSON.stringify(tags)}`);
    assert.ok(tags.includes('tick'), 'and deferred');
  });

  // The same rule stated as the symptom it prevents: this is what the user
  // actually sees when the bucket is dropped. PATCH deferUntil — the third
  // spelling of the same operation — already behaves this way, so a set_tickler
  // that differs is also a parity break between two routes of one service.
  it('a deferred someday task wakes back into someday, not the inbox', async () => {
    const cap = await ctx.mcp.capture('someday item that wakes up');
    await ctx.mcp.clarify({ uuid: cap.uuid, bucket: 'someday' });
    await ctx.mcp.setTickler(cap.uuid, PAST_WAKE);

    assert.deepEqual(await bucketsOn(cap.uuid), ['someday'], 'woke where it was filed');
  });

  // --- set_tickler with a bucket: re-file and defer in one call ---------------
  // Without one, the task keeps its bucket; with one, it is re-filed there
  // (the old state tag off) and deferred, so parking a `next` task as
  // someday-until-a-date no longer takes a second modify_task call.

  it('set_tickler with a bucket re-files the task there and defers it (MCP)', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'next item to park', tags: ['next'] });

    const done = await ctx.mcp.setTickler(uuid, FUTURE, { bucket: 'someday' });
    assertIsTickler(done);
    assert.deepEqual([...done.tags].sort(), ['someday', 'tick']);
  });

  it('POST /tasks/:id/tickler with a bucket re-files the task there and defers it (REST)', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'next item to park over rest', tags: ['next'] });

    const res = await ctx.api.setTickler(uuid, FUTURE, { bucket: 'someday' });
    assert.equal(res.status, 200);
    assert.deepEqual((await tagsOf(uuid)).sort(), ['someday', 'tick']);
  });

  it('a task re-filed by set_tickler wakes into its new bucket', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'next item that wakes someday', tags: ['next'] });
    await ctx.mcp.setTickler(uuid, PAST_WAKE, { bucket: 'someday' });

    assert.deepEqual(await bucketsOn(uuid), ['someday'], 'woke into the bucket it was re-filed to');
  });

  it('set_tickler into waiting records the blocker, on both transports', async () => {
    const a = await ctx.mcp.addTask({ description: 'park on legal (mcp)', tags: ['next'] });
    const b = await ctx.mcp.addTask({ description: 'park on legal (rest)', tags: ['next'] });

    const viaMcp = await ctx.mcp.setTickler(a.uuid, FUTURE, { bucket: 'waiting', waitingOn: 'Legal' });
    assert.equal(viaMcp.waitingon, 'Legal');
    const viaRest = await ctx.api.setTickler(b.uuid, FUTURE, { bucket: 'waiting', waitingOn: 'Legal' });
    assert.equal(viaRest.status, 200);
    assert.deepEqual((await tagsOf(b.uuid)).sort(), ['tick', 'waiting']);
  });

  it('set_tickler refuses waiting without a blocker, and an unknown bucket, on both transports', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'stays next', tags: ['next'] });

    assert.equal((await ctx.mcp.setTicklerExpectingError(uuid, FUTURE, { bucket: 'waiting' })).isError, true);
    assert.equal((await ctx.mcp.setTicklerExpectingError(uuid, FUTURE, { bucket: 'later' })).isError, true);
    assert.equal((await ctx.api.setTickler(uuid, FUTURE, { bucket: 'waiting' })).status, 400);
    assert.equal((await ctx.api.setTickler(uuid, FUTURE, { bucket: 'later' })).status, 400);

    assert.deepEqual(await tagsOf(uuid), ['next'], 'a refused call changes nothing');
  });
});

// Reading the tickler. The set is "every task still asleep", and a task can be
// asleep two ways: a future `wait` (which flips its TW status to `waiting`, so
// it leaves the pending export) or — for a +tick task dated by hand — a future
// `due` alone, which leaves it status:pending. Defining the set as a
// status:waiting export catches only the first, so a due-only tickler was held
// out of every dashboard bucket AND missing from the tickler list: visible
// nowhere.
describe('tickler: reading the deferred set', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const PAST = '2020-01-01';

  const ticklerIdsRest = async () => (await ctx.api.tickler()).body.map((t) => t.id);
  const ticklerUuidsMcp = async () => (await ctx.mcp.listTickler()).map((t) => t.uuid);
  const dashboard = async () => (await ctx.api.dashboard()).body;

  it('includes a tickler dated by due alone, on both transports', async () => {
    // +tick with a due date and NO wait — the shape that stays status:pending.
    const { uuid } = await ctx.mcp.addTask({
      description: 'due-only tickler',
      tags: ['tick'],
      due: FUTURE,
    });

    assert.ok((await ticklerIdsRest()).includes(uuid), 'REST tickler shows it');
    assert.ok((await ticklerUuidsMcp()).includes(uuid), 'MCP tickler shows it');
  });

  it('shows a due-only tickler on the dashboard tickler tab', async () => {
    const { uuid } = await ctx.mcp.addTask({
      description: 'due-only on the dashboard',
      tags: ['tick'],
      due: FUTURE,
    });

    const dash = await dashboard();
    assert.equal(dash.states.tickler.some((t) => t.uuid === uuid), true, 'in the tickler tab');
    assert.equal(dash.counts.tickler, 1, 'and counted');
  });

  it('still includes a wait-deferred tickler, on both transports', async () => {
    const t = await ctx.mcp.addTickler('wait-deferred tickler', FUTURE);

    assert.ok((await ticklerIdsRest()).includes(t.uuid), 'REST tickler shows it');
    assert.ok((await ticklerUuidsMcp()).includes(t.uuid), 'MCP tickler shows it');
    assert.equal((await dashboard()).states.tickler.some((r) => r.uuid === t.uuid), true);
  });

  it('drops a tickler once its date has passed — it is awake, not deferred', async () => {
    const { uuid } = await ctx.mcp.addTask({
      description: 'woken tickler',
      tags: ['tick'],
      due: PAST,
    });

    assert.equal((await ticklerIdsRest()).includes(uuid), false, 'not in the REST tickler');
    assert.equal((await ticklerUuidsMcp()).includes(uuid), false, 'not in the MCP tickler');

    const dash = await dashboard();
    assert.equal(dash.states.tickler.some((t) => t.uuid === uuid), false, 'not in the tab');
    assert.equal(dash.states.inbox.some((t) => t.uuid === uuid), true, 'back in the inbox');
  });

  it('leaves a non-tickler with a future due date out of the set', async () => {
    const { uuid } = await ctx.mcp.addTask({
      description: 'next item due later',
      tags: ['next'],
      due: FUTURE,
    });

    assert.equal((await ticklerIdsRest()).includes(uuid), false, 'not in the REST tickler');
    assert.equal((await ticklerUuidsMcp()).includes(uuid), false, 'not in the MCP tickler');
  });

  it('reports the same set on both transports', async () => {
    const dueOnly = await ctx.mcp.addTask({
      description: 'parity due-only',
      tags: ['tick'],
      due: FUTURE,
    });
    const waitDeferred = await ctx.mcp.addTickler('parity wait-deferred', FUTURE);

    const rest = (await ticklerIdsRest()).sort();
    const mcp = (await ticklerUuidsMcp()).sort();
    assert.deepEqual(mcp, rest, 'transports agree');
    assert.deepEqual(rest, [dueOnly.uuid, waitDeferred.uuid].sort(), 'and hold both kinds');
  });
});
