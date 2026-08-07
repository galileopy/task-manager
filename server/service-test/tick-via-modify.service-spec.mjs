// `+tick` is the tickler tag: it means "parked until a return date", so it is
// only well-formed alongside a `wait`. set_tickler / add_tickler (and the REST
// PATCH deferUntil) set the two together; a bare tag edit that adds `tick`
// leaves a task tagged deferred with nothing to wake it — invisible on every
// list, which is exactly the malformed state a day:wrap once produced.
//
// So a raw modify may not INTRODUCE tick without a defer date, on either
// transport. Removing tick, or carrying it along on a task that is already
// deferred, is untouched — this fires only when a write ASKS to add the tag.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

const FUTURE = '2099-01-01';

describe('the tickler tag is set by set_tickler, not a bare modify', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const tagsOf = async (uuid, search) => {
    const rows = await ctx.mcp.listTasks({ status: 'all', search });
    return rows.find((r) => r.uuid === uuid)?.tags || [];
  };

  it('MCP modify_task adding tick with no defer date is rejected, and adds nothing', async () => {
    const t = await ctx.mcp.capture('mcp bare tick add');
    const res = await ctx.mcp.modifyTaskExpectingError({ uuid: t.uuid, addTags: ['tick'] });
    assert.equal(res.isError, true, 'rejected');
    assert.deepEqual(await tagsOf(t.uuid, 'mcp bare tick add'), ['in'], 'still just +in, no tick');
  });

  it('MCP modify_task replacing tags with a bare tick is rejected', async () => {
    const t = await ctx.mcp.capture('mcp tags replace bare tick');
    const res = await ctx.mcp.modifyTaskExpectingError({ uuid: t.uuid, tags: ['tick', 'next'] });
    assert.equal(res.isError, true, 'rejected');
    assert.deepEqual(await tagsOf(t.uuid, 'mcp tags replace bare tick'), ['in'], 'unchanged');
  });

  it('REST PATCH replacing tags with a bare tick is a 400', async () => {
    const t = await ctx.mcp.capture('rest bare tick add');
    const res = await ctx.api.patchTask(t.uuid, { tags: ['tick'] });
    assert.equal(res.status, 400);
    assert.deepEqual(await tagsOf(t.uuid, 'rest bare tick add'), ['in'], 'unchanged');
  });

  // The sanctioned defers still work: both set tick AND a wait in one call.
  it('set_tickler still defers the task (MCP)', async () => {
    const t = await ctx.mcp.capture('mcp proper defer');
    const done = await ctx.mcp.setTickler(t.uuid, FUTURE);
    assert.ok([...done.tags].includes('tick'), 'carries +tick');
    assert.ok(done.wait, 'and a wait date');
  });

  it('REST PATCH deferUntil still defers the task', async () => {
    const t = await ctx.mcp.capture('rest proper defer');
    const res = await ctx.api.patchTask(t.uuid, { deferUntil: FUTURE });
    assert.equal(res.status, 200);
    const ticklerIds = (await ctx.api.tickler()).body.map((r) => r.id);
    assert.ok(ticklerIds.includes(t.uuid), 'moved into the tickler');
  });

  // Removing the tag, or touching an already-deferred task, must not trip the
  // guard — it fires only on a write that asks to ADD tick.
  it('an already-deferred task can still be edited without re-tripping the guard', async () => {
    const t = await ctx.mcp.capture('deferred then edited');
    await ctx.mcp.setTickler(t.uuid, FUTURE);
    const edited = await ctx.mcp.modifyTask({ uuid: t.uuid, gtdnote: 'a note' });
    assert.ok([...edited.tags].includes('tick'), 'still deferred');
    assert.equal(edited.gtdnote, 'a note', 'edit applied');
  });
});
