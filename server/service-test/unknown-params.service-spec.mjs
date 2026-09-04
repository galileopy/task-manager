// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// A misspelled parameter must be REJECTED BY NAME, not silently dropped.
//
// The failure this pins: the tools were registered with `server.tool(name, desc,
// inputSchema.shape, cb)`, and from a raw shape the SDK rebuilds its own Zod
// object — which strips unknown keys by default. So `porject: 'x'` never reached
// execute(); the tool ran as if the caller had passed nothing, and the caller got
// a success back for a write that did not happen. A guard inside a tool cannot
// fix this, because the key is gone before the tool is called: ModifyTaskTool's
// change-free check catches a typo that is the ONLY argument, but not one sitting
// alongside a valid change.
//
// The fix is at registration: `registerTool(name, { inputSchema: <strict object> })`
// keeps the schema we wrote instead of rebuilding it, so an unknown key fails
// validation and the message names it. It also advertises additionalProperties:
// false, so a client can see the constraint rather than discovering it by
// silently losing an argument.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('unknown MCP parameters are rejected by name', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('every tool advertises that it accepts no extra properties', async () => {
    const tools = await ctx.mcp.listToolSchemas();
    assert.ok(tools.length > 0, 'the server advertises tools at all');

    const permissive = tools
      .filter((t) => t.inputSchema?.additionalProperties !== false)
      .map((t) => t.name);
    assert.deepEqual(permissive, [], 'no tool advertises an open input schema');
  });

  it('names the misspelled key when it sits alongside a valid change', async () => {
    const task = await ctx.mcp.capture('typo alongside a real change');

    const res = await ctx.mcp.modifyTaskExpectingError({
      uuid: task.uuid,
      addTags: ['next'],
      porject: 'tasks-app',
    });

    assert.equal(res.isError, true, 'rejected rather than partially applied');
    assert.match(res.text, /porject/, 'the message names the offending key');
  });

  it('leaves the task untouched when it rejects a misspelled key', async () => {
    const task = await ctx.mcp.capture('nothing applied on rejection');

    await ctx.mcp.modifyTaskExpectingError({
      uuid: task.uuid,
      addTags: ['next'],
      porject: 'tasks-app',
    });

    const [after] = await ctx.mcp.listTasks({ search: 'nothing applied on rejection' });
    assert.deepEqual([...after.tags].sort(), ['in'], 'the valid half was not applied either');
    assert.equal(after.project, undefined, 'and the misspelled one certainly was not');
  });

  it('rejects an unknown key on a create, so no task is silently made wrong', async () => {
    const res = await ctx.mcp.addTaskExpectingError({
      description: 'create with a bad key',
      proj: 'tasks-app',
    });

    assert.equal(res.isError, true);
    assert.match(res.text, /proj/, 'the message names the offending key');

    const found = await ctx.mcp.listTasks({ search: 'create with a bad key' });
    assert.equal(found.length, 0, 'nothing was created');
  });

  it('rejects an unknown key on a read too', async () => {
    const res = await ctx.mcp.listTasksExpectingError({ porject: 'tasks-app' });
    assert.equal(res.isError, true);
    assert.match(res.text, /porject/);
  });

  // The guard must not cost the tools their normal behaviour: every declared
  // parameter still goes through, including the optional ones.
  it('still accepts every declared parameter', async () => {
    const task = await ctx.mcp.addTask({
      description: 'all declared params',
      project: 'tasks-app',
      tags: ['next'],
      priority: 'H',
      due: '2099-01-01',
    });
    assert.equal(task.project, 'tasks-app');
    assert.equal(task.priority, 'H');

    const modified = await ctx.mcp.modifyTask({
      uuid: task.uuid,
      project: 'tasks-app.haskell',
      addTags: ['waiting'],
      waitingon: 'Legal',
    });
    assert.equal(modified.project, 'tasks-app.haskell');
  });
});
