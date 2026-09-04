// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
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

  // --- `tags` full-set replacement -----------------------------------------
  // The MCP tool had no `tags` param, so zod stripped it and modify() fell to
  // its empty-spec no-op read — returning the unchanged task, which reads as
  // success. REST (PATCH /api/v1/tasks) accepted `tags` all along, so this was
  // also a transport-parity hole.

  it('replaces the whole tag set via tags on the MCP transport', async () => {
    const desc = 'ABC-0000 modify tags replacement';
    const { uuid } = await ctx.mcp.addTask({ description: desc, tags: ['in'] });

    const modified = await ctx.mcp.modifyTask({ uuid, tags: ['next'] });
    assert.equal(modified.description, desc);
    assert.deepEqual([...modified.tags].sort(), ['next']);
  });

  it('clears every tag when tags is an empty array', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'strip my tags', tags: ['in', 'next'] });

    const modified = await ctx.mcp.modifyTask({ uuid, tags: [] });
    assert.deepEqual(modified.tags ?? [], []);
  });

  it('replaces the set including a hyphenated tag', async () => {
    const desc = 'ABC-0000 modify tags hyphenated';
    const { uuid } = await ctx.mcp.addTask({ description: desc, tags: ['in'] });

    const modified = await ctx.mcp.modifyTask({ uuid, tags: ['reviews', 'gc-refine'] });
    assert.equal(modified.description, desc);
    assert.deepEqual([...modified.tags].sort(), ['gc-refine', 'reviews']);
  });

  it('applies removeTags then addTags on top of a tags replacement', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'compose tag edits', tags: ['in'] });

    const modified = await ctx.mcp.modifyTask({
      uuid,
      tags: ['someday', 'stale'],
      removeTags: ['stale'],
      addTags: ['next'],
    });
    assert.deepEqual([...modified.tags].sort(), ['next', 'someday']);
  });

  it('reaches the same tag set through REST as through MCP (transport parity)', async () => {
    const viaMcp = await ctx.mcp.addTask({ description: 'parity mcp', tags: ['in'] });
    const viaRest = await ctx.mcp.addTask({ description: 'parity rest', tags: ['in'] });

    const mcpResult = await ctx.mcp.modifyTask({ uuid: viaMcp.uuid, tags: ['next', 'gc-refine'] });
    const restResult = await ctx.api.patchTask(viaRest.uuid, { tags: ['next', 'gc-refine'] });
    assert.equal(restResult.status, 200);

    const restTags = (await ctx.mcp.listTasks({ search: 'parity rest' }))[0].tags;
    assert.deepEqual([...mcpResult.tags].sort(), [...restTags].sort());
  });

  // --- silence is the real defect ------------------------------------------
  // A modify that changes nothing must say so. Returning the task payload made
  // the caller read a dropped param as "applied" — that silence is why the bug
  // cost a CLI fallback instead of showing up as an error.
  //
  // The MCP SDK builds its own zod object from `inputSchema.shape` (server.mjs)
  // and zod v4 STRIPS unknown keys, so a misspelled param never reaches
  // execute() and cannot be named in the error. It does, however, leave the
  // spec change-free — so the no-op guard below is what catches a typo too.

  it('rejects a spec carrying no changes instead of returning the task unchanged', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'no-op guard', tags: ['in'] });

    const res = await ctx.mcp.modifyTaskExpectingError({ uuid });
    assert.equal(res.isError, true, 'a change-free modify must error, not report success');
    assert.match(res.text, /no changes/i);
  });

  it('rejects a misspelled parameter, which arrives stripped and therefore change-free', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'typo guard', tags: ['in'] });

    const res = await ctx.mcp.modifyTaskExpectingError({ uuid, tagz: ['next'] });
    assert.equal(res.isError, true, 'a misspelled param must surface as an error, not a no-op');

    const [after] = await ctx.mcp.listTasks({ search: 'typo guard' });
    assert.deepEqual([...after.tags].sort(), ['in'], 'and must not have changed anything');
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
