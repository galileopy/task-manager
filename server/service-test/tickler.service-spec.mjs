// The tickler pair — two clear operations, both on both transports:
//   add_tickler : create a NEW task straight into the tickler (one call).
//   set_tickler : defer an EXISTING task into the tickler (the former
//                 gtd_tickle, renamed to drop the branding).
//
// A tickler is a task parked with +tick and a future wait, so it leaves the
// pending set until the return date and shows only in the tickler list — never
// in the inbox. add_tickler is the capability that used to be missing: before
// it, a new deferred item meant capture-then-find-uuid-then-tickle.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

const FUTURE = '2099-01-01';
const STATE_TAGS = ['in', 'next', 'waiting', 'someday'];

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
    assert.ok(!STATE_TAGS.some((g) => tw.tags.includes(g)), 'no GTD-state tag');
    assert.ok(tw.wait, 'wait date set');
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

  it('set_tickler defers an existing task, clearing GTD-state tags (MCP)', async () => {
    const cap = await ctx.mcp.gtdCapture('file taxes'); // arrives +in
    const done = await ctx.mcp.setTickler(cap.uuid, FUTURE);
    assertIsTickler(done);

    assert.ok((await ticklerIds()).includes(cap.uuid), 'moved into the tickler');
    assert.equal((await inboxUuidsMcp()).includes(cap.uuid), false, 'left the inbox');
  });
});
