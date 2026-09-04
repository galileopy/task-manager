// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The converse of the blocker invariant. `waitingon` is cleared when the
// `waiting` tag comes off; this is the other direction — the tag must not go on
// without a blocker, or the task renders "Waiting on: not specified" and the
// Waiting page's Edit blocker acts on nothing.
//
// Only the REST PATCH guarded this. clarify_task's waitingOn is optional and
// modify_task could add the tag bare, so the bad state was reachable from the MCP
// side (two tasks in the real store got there that way).
//
// Deliberately narrow: it fires when a write ASKS for the waiting tag, not
// whenever a waiting task is touched — otherwise the tasks already in the bad
// state could not be edited, including to repair them.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('entering the waiting bucket requires a blocker', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('MCP clarify to waiting without waitingOn is rejected', async () => {
    const t = await ctx.mcp.capture('mcp clarify bare waiting');
    const res = await ctx.mcp.clarifyExpectingError({ uuid: t.uuid, bucket: 'waiting' });
    assert.equal(res.isError, true, 'rejected');
  });

  it('MCP modify_task adding the waiting tag bare is rejected', async () => {
    const t = await ctx.mcp.capture('mcp modify bare waiting');
    const res = await ctx.mcp.modifyTaskExpectingError({
      uuid: t.uuid,
      addTags: ['waiting'],
      removeTags: ['in'],
    });
    assert.equal(res.isError, true, 'rejected');
  });

  it('MCP modify_task replacing tags with a bare waiting is rejected', async () => {
    const t = await ctx.mcp.capture('mcp tags replace bare waiting');
    const res = await ctx.mcp.modifyTaskExpectingError({ uuid: t.uuid, tags: ['waiting'] });
    assert.equal(res.isError, true, 'rejected');
  });

  it('the same writes succeed with a blocker', async () => {
    const a = await ctx.mcp.capture('clarify with blocker');
    const viaClarify = await ctx.mcp.clarify({ uuid: a.uuid, bucket: 'waiting', waitingOn: 'Legal' });
    assert.equal(viaClarify.waitingon, 'Legal');

    const b = await ctx.mcp.capture('modify with blocker');
    const viaModify = await ctx.mcp.modifyTask({
      uuid: b.uuid,
      addTags: ['waiting'],
      removeTags: ['in'],
      waitingon: 'Ops',
    });
    assert.equal(viaModify.waitingon, 'Ops');
  });

  it('REST PATCH to waiting without waitingOn is still a 400', async () => {
    const t = await ctx.mcp.capture('rest bare waiting');
    const res = await ctx.api.patchTask(t.uuid, { status: 'waiting' });
    assert.equal(res.status, 400);
  });

  // A task that is ALREADY waiting keeps its blocker, so a write that merely
  // carries the tag along is not "asking" for the bucket and must pass.
  it('an unrelated edit to a waiting task is allowed', async () => {
    const t = await ctx.mcp.capture('waiting then edited');
    await ctx.mcp.clarify({ uuid: t.uuid, bucket: 'waiting', waitingOn: 'Legal' });
    const done = await ctx.mcp.modifyTask({ uuid: t.uuid, addTags: ['focus'] });
    assert.ok(done.tags.includes('waiting'), 'still waiting');
    assert.equal(done.waitingon, 'Legal');
  });

  // The repair path for the tasks already in the bad state: they must remain
  // editable, including moving them out of the bucket.
  it('a task already stuck in bare waiting can still be repaired', async () => {
    const t = await ctx.mcp.addTask({ description: 'legacy bare waiting', tags: ['waiting'] });
    assert.ok(!t.waitingon, 'arranged with no blocker');

    // Give it a blocker.
    const named = await ctx.mcp.modifyTask({ uuid: t.uuid, waitingon: 'Legal' });
    assert.equal(named.waitingon, 'Legal');

    // Or move it out of the bucket entirely.
    const t2 = await ctx.mcp.addTask({ description: 'legacy bare waiting 2', tags: ['waiting'] });
    const moved = await ctx.mcp.clarify({ uuid: t2.uuid, bucket: 'someday' });
    assert.deepEqual([...moved.tags].sort(), ['someday']);
  });
});
