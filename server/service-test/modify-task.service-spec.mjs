// modify_task tag handling + the dashboard bucket transitions that call
// TaskService.modify under the hood (POST /tasks/:uuid/{next,someday}).
//
// Regression: modify_task addTags/removeTags emitted positional `+tag`/`-tag`
// args; a hyphenated `+gc-refine` was parsed as replacement description text,
// wiping the description and never changing the tag. Fixed by reading the
// current tags and writing the whole set via the `tags:` attribute.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('modify_task tags', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('adds a hyphenated tag without clobbering the description', async () => {
    const desc = 'ABC-0000 modify hyphenated tag';
    const { uuid } = await ctx.mcp.addTask({ description: desc, tags: ['in'] });

    const modified = await ctx.mcp.modifyTask({ uuid, addTags: ['gc-refine'] });
    assert.equal(modified.description, desc);
    assert.deepEqual([...modified.tags].sort(), ['gc-refine', 'in']);
  });

  it('removes only the named tag and preserves the rest and the description', async () => {
    const desc = 'ABC-0000 modify remove tag';
    const { uuid } = await ctx.mcp.addTask({ description: desc, tags: ['in', 'gc-refine'] });

    const modified = await ctx.mcp.modifyTask({ uuid, removeTags: ['in'] });
    assert.equal(modified.description, desc);
    assert.deepEqual([...modified.tags].sort(), ['gc-refine']);
  });

  it('promotes an inbox task to next via the REST route (adds next, strips in)', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'promote me', tags: ['in'] });

    const res = await ctx.api.next(uuid);
    assert.equal(res.status, 200);

    const dashboard = (await ctx.api.dashboard()).body;
    assert.equal(dashboard.states.next.some((t) => t.uuid === uuid), true);
    assert.equal(dashboard.states.inbox.some((t) => t.uuid === uuid), false);
  });

  it('moves a next task to someday via the REST route', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'defer me', tags: ['next'] });

    const res = await ctx.api.someday(uuid);
    assert.equal(res.status, 200);

    const dashboard = (await ctx.api.dashboard()).body;
    assert.equal(dashboard.states.someday.some((t) => t.uuid === uuid), true);
    assert.equal(dashboard.states.next.some((t) => t.uuid === uuid), false);
  });
});
