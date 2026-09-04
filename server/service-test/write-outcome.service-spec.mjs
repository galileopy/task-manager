// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// What a mutation reports must be what the STORE says happened, not what the
// `task` exit code says.
//
// Taskwarrior exits non-zero whenever any task its filter matched was refused —
// even though it commits the ones that succeeded — and it prints the refusal on
// STDOUT ("... is neither pending nor waiting.", "... not started."), leaving
// stderr empty. The service read only stderr, so it fell through to rethrowing
// the raw execFile error: a bare "Command failed: <the whole argv>" naming no
// reason, for a write that had already landed. A caller retrying then got a
// different message again, and read it as a second, unrelated fault.
//
// So: the state a verb asks for is the verb's contract. If the store already
// shows it, the call succeeded — completing a completed task is not a failure.
// Where the store does NOT show it, the refusal is reported with Taskwarrior's
// own reason, and never with the argv (which embeds the taskrc path).

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('a write reports the outcome the store holds', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  // --- the reported bug: a landed write reported as a failure ---------------

  it('complete_task on an already-completed task succeeds (MCP)', async () => {
    const t = await ctx.mcp.capture('completed twice over mcp');
    await ctx.mcp.completeTask(t.uuid);

    const again = await ctx.mcp.completeTask(t.uuid);
    assert.equal(again.status, 'completed', 'reports the completed task, not a failure');
  });

  it('POST /tasks/:id/complete on an already-completed task answers 200', async () => {
    const t = await ctx.mcp.capture('completed twice over rest');
    await ctx.api.done(t.uuid);

    const again = await ctx.api.done(t.uuid);
    assert.equal(again.status, 200, `expected 200, got ${again.status}`);
  });

  it('stop_task on a task that is not started succeeds (MCP)', async () => {
    const t = await ctx.mcp.capture('never started over mcp');
    const stopped = await ctx.mcp.stopTask(t.uuid);
    assert.ok(!stopped.start, 'the task is not running, which is what stop asked for');
  });

  it('POST /tasks/:id/stop on a task that is not started answers 200', async () => {
    const t = await ctx.mcp.capture('never started over rest');
    const res = await ctx.api.stop(t.uuid);
    assert.equal(res.status, 200, `expected 200, got ${res.status}`);
  });

  it('start_task on an already-started task succeeds (MCP)', async () => {
    const t = await ctx.mcp.capture('started twice over mcp');
    await ctx.mcp.startTask(t.uuid);

    const again = await ctx.mcp.startTask(t.uuid);
    assert.ok(again.start, 'still running, which is what start asked for');
  });

  // --- the other direction: a refusal the store does NOT satisfy ------------
  // Guard rail on the above — "decide from the store" must not become "swallow
  // every failure". Dropping a task then completing it cannot reach `completed`,
  // so it stays an error, and a caller mistake rather than a server fault.

  it('completing a dropped task is still refused, as a bad request', async () => {
    const t = await ctx.mcp.capture('dropped then completed');
    await ctx.api.drop(t.uuid);

    const res = await ctx.api.done(t.uuid);
    assert.equal(res.status, 400, `expected 400, got ${res.status}`);
  });

  it('the refusal carries Taskwarrior’s reason, not the command line', async () => {
    const t = await ctx.mcp.capture('refusal reason over rest');
    await ctx.api.drop(t.uuid);

    const body = JSON.stringify((await ctx.api.done(t.uuid)).body);
    assert.ok(body.includes('neither pending nor waiting'), `no reason given: ${body}`);
    assert.equal(body.includes('Command failed'), false, `leaked argv: ${body}`);
    assert.equal(body.includes('taskrc'), false, `leaked taskrc path: ${body}`);
  });

  it('the MCP refusal names the reason too, and not the argv', async () => {
    const t = await ctx.mcp.capture('refusal reason over mcp');
    await ctx.mcp.deleteTask(t.uuid);

    const res = await ctx.mcp.completeTaskExpectingError(t.uuid);
    assert.equal(res.isError, true, 'reported as an error');
    assert.ok(res.text.includes('neither pending nor waiting'), `no reason: ${res.text}`);
    assert.equal(res.text.includes('Command failed'), false, `leaked argv: ${res.text}`);
    assert.equal(res.text.includes('taskrc'), false, `leaked taskrc path: ${res.text}`);
  });
});
