// add_task tag handling — drives the real MCP add_task tool (and the REST
// capture route) against a live instance + real Taskwarrior store.
//
// Regression: a hyphenated tag (e.g. `gc-refine`) passed positionally as
// `+gc-refine` was consumed by Taskwarrior as replacement description text,
// clobbering the description and dropping the tag. Fixed by writing the tag set
// via the `tags:` attribute. The reported "2+ tags" framing was a misdiagnosis
// — the trigger is a hyphen in the tag, not the count — so both are covered.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('add_task tags', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('attaches a single tag and leaves the description intact', async () => {
    const created = await ctx.mcp.addTask({ description: 'single tag task', tags: ['in'] });
    assert.equal(created.description, 'single tag task');
    assert.deepEqual([...created.tags].sort(), ['in']);
  });

  it('attaches every tag when several plain tags are passed', async () => {
    const created = await ctx.mcp.addTask({ description: 'multi plain', tags: ['a', 'b', 'c'] });
    assert.equal(created.description, 'multi plain');
    assert.deepEqual([...created.tags].sort(), ['a', 'b', 'c']);
  });

  it('attaches both tags without clobbering the description when a hyphenated tag is included', async () => {
    const desc = 'ABC-0000 hyphenated tag regression';
    const created = await ctx.mcp.addTask({ description: desc, tags: ['in', 'gc-refine'] });

    // The description must survive verbatim (the bug set it to "… +gc-refine").
    assert.equal(created.description, desc);
    assert.deepEqual([...created.tags].sort(), ['gc-refine', 'in']);

    // And it must be observable through the read surface, not just the response.
    const [listed] = await ctx.mcp.listTasks({ status: 'pending' });
    assert.equal(listed.description, desc);
    assert.deepEqual([...listed.tags].sort(), ['gc-refine', 'in']);
  });

  it('attaches a hyphenated tag via the REST capture route too', async () => {
    const desc = 'capture with hyphenated tag';
    const res = await ctx.api.addTask({ description: desc, tags: ['in', 'gc-refine'] });
    assert.equal(res.status, 200);
    assert.equal(res.body.task.description, desc);
    assert.deepEqual([...res.body.task.tags].sort(), ['gc-refine', 'in']);
  });
});
