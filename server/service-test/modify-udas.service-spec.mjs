// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Setting the GTD user-defined attributes through modify — over BOTH transports.
//
// Gap: modify_task exposed none of the UDAs the service already accepted
// (context, energy, estimate, waitingon, gtdnote, gtdparent), so an agent had to
// shell out to the CLI for them. `brainpower` was worse — absent from the
// service's allowlist AND from mcp/taskrc.contract-snippet, so no transport could set
// it and a fresh machine would not even declare the attribute.
//
// The store these tests run against is built from that same snippet
// (test-store.mjs), so a brainpower test fails with "unknown attribute" until
// the snippet declares it — the snippet gap is covered here, not just the code.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('modify UDAs', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  // --- MCP transport ---------------------------------------------------------

  it('sets energy through the MCP transport', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'set energy' });

    const modified = await ctx.mcp.modifyTask({ uuid, energy: 'high' });
    assert.equal(modified.energy, 'high');
  });

  it('sets a numeric estimate through the MCP transport', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'set estimate' });

    const modified = await ctx.mcp.modifyTask({ uuid, estimate: 90 });
    assert.equal(Number(modified.estimate), 90);
  });

  it('sets brainpower through the MCP transport', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'set brainpower' });

    const modified = await ctx.mcp.modifyTask({ uuid, brainpower: 'H' });
    assert.equal(modified.brainpower, 'H');
  });

  it('sets context, waitingon, gtdnote and gtdparent through the MCP transport', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'set the string udas' });
    const { uuid: parentUuid } = await ctx.mcp.addTask({ description: 'the parent' });

    // waitingon is only accepted on a task that ends up tagged waiting.
    const modified = await ctx.mcp.modifyTask({
      uuid,
      tags: ['waiting'],
      context: '@computer',
      waitingon: 'the reviewer',
      gtdnote: 'a note worth keeping',
      gtdparent: parentUuid,
    });
    assert.equal(modified.context, '@computer');
    assert.equal(modified.waitingon, 'the reviewer');
    assert.equal(modified.gtdnote, 'a note worth keeping');
    assert.equal(modified.gtdparent, parentUuid);
  });

  // The reported friction was *bulk* UDA edits — one call must carry several.
  it('sets several UDAs in a single call', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'bulk uda edit' });

    const modified = await ctx.mcp.modifyTask({
      uuid,
      energy: 'low',
      brainpower: 'L',
      estimate: 15,
    });
    assert.equal(modified.energy, 'low');
    assert.equal(modified.brainpower, 'L');
    assert.equal(Number(modified.estimate), 15);
  });

  it('clears a UDA when passed null', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'clear a uda' });
    await ctx.mcp.modifyTask({ uuid, gtdnote: 'to be removed' });

    const modified = await ctx.mcp.modifyTask({ uuid, gtdnote: null });
    assert.equal(modified.gtdnote ?? null, null);
  });

  it('sets a UDA alongside a tag change in one call', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'uda plus tags', tags: ['in'] });

    const modified = await ctx.mcp.modifyTask({ uuid, energy: 'high', tags: ['next'] });
    assert.equal(modified.energy, 'high');
    assert.deepEqual([...modified.tags].sort(), ['next']);
  });

  // Taskwarrior declares uda.energy.values / uda.brainpower.values, so an
  // out-of-range value is a CLI error. Reject it at the schema instead, where the
  // message can name the accepted values.
  // Both assert the rejection names the offending FIELD — proving it came from
  // schema validation. Asserting only `isError` would pass vacuously while the
  // param is still missing from the schema: an unknown key gets stripped and
  // trips the change-free guard instead, which is a different failure entirely.
  it('rejects an energy value outside the declared set', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'bad energy' });

    const res = await ctx.mcp.modifyTaskExpectingError({ uuid, energy: 'extreme' });
    assert.equal(res.isError, true);
    assert.match(res.text, /energy/, 'rejection must come from validating energy');

    const [after] = await ctx.mcp.listTasks({ search: 'bad energy' });
    assert.notEqual(after.energy, 'extreme', 'and the bad value must not have landed');
  });

  it('rejects a brainpower value outside the declared set', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'bad brainpower' });

    const res = await ctx.mcp.modifyTaskExpectingError({ uuid, brainpower: 'XL' });
    assert.equal(res.isError, true);
    assert.match(res.text, /brainpower/, 'rejection must come from validating brainpower');
  });

  // --- REST transport + parity ----------------------------------------------

  it('sets brainpower through the REST transport', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'rest brainpower' });

    const res = await ctx.api.patchTask(uuid, { brainpower: 'L' });
    assert.equal(res.status, 200);
    assert.equal(res.body.brainpower, 'L');
  });

  it('reaches the same stored UDAs through REST as through MCP (transport parity)', async () => {
    const viaMcp = await ctx.mcp.addTask({ description: 'uda parity mcp' });
    const viaRest = await ctx.mcp.addTask({ description: 'uda parity rest' });

    const mcpResult = await ctx.mcp.modifyTask({
      uuid: viaMcp.uuid,
      energy: 'high',
      brainpower: 'H',
      estimate: 45,
    });
    const restResult = await ctx.api.patchTask(viaRest.uuid, {
      energy: 'high',
      brainpower: 'H',
      timeEstimateMinutes: 45,
    });
    assert.equal(restResult.status, 200);

    const [restStored] = await ctx.mcp.listTasks({ search: 'uda parity rest' });
    assert.equal(restStored.energy, mcpResult.energy);
    assert.equal(restStored.brainpower, mcpResult.brainpower);
    assert.equal(Number(restStored.estimate), Number(mcpResult.estimate));
  });
});
