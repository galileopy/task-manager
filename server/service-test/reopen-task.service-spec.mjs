// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Reopening a closed task — completed or dropped — back to pending. Taskwarrior
// has no `reopen` verb; the CLI spelling is `modify status:pending end:`, which
// no tool or route exposed, so a task closed by mistake could only come back by
// hand.
//
// With no bucket the task keeps the tags it closed with, so it returns to the
// bucket it was in. A bucket re-files it on the way back, and a refusal (waiting
// with no blocker) must leave the task closed rather than half-reopened.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

const UNKNOWN_UUID = '00000000-0000-4000-8000-000000000000';

describe('reopening a closed task', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  async function completed(description, tags = ['next']) {
    const { uuid } = await ctx.mcp.addTask({ description, tags });
    await ctx.mcp.completeTask(uuid);
    return uuid;
  }

  it('MCP reopen_task brings a completed task back to its bucket', async () => {
    const uuid = await completed('mcp reopen completed', ['someday', 'api']);

    const reopened = await ctx.mcp.reopenTask({ uuid });

    assert.equal(reopened.status, 'pending');
    assert.equal(reopened.end, undefined, 'end cleared');
    assert.deepEqual([...reopened.tags].sort(), ['api', 'someday']);
  });

  it('REST reopen brings a dropped task back and the dashboard shows it', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'rest reopen dropped', tags: ['next'] });
    await ctx.mcp.deleteTask(uuid);

    const res = await ctx.api.reopen(uuid);

    const dash = (await ctx.api.dashboard()).body;
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'next');
    assert.ok(dash.states.next.some((r) => r.uuid === uuid), 'back in next');
  });

  it('a reopened task leaves the Done list', async () => {
    const uuid = await completed('leaves done');

    await ctx.api.reopen(uuid);

    const done = (await ctx.api.doneList()).body.tasks;
    assert.equal(done.some((t) => t.uuid === uuid), false);
  });

  it('a bucket re-files the task on the way back, replacing its state tag', async () => {
    const uuid = await completed('reopen into someday', ['next', 'api']);

    const viaMcp = await ctx.mcp.reopenTask({ uuid, bucket: 'someday' });

    assert.deepEqual([...viaMcp.tags].sort(), ['api', 'someday']);
  });

  it('REST reopen into waiting records the blocker', async () => {
    const uuid = await completed('reopen into waiting');

    const res = await ctx.api.reopen(uuid, { bucket: 'waiting', waitingOn: 'Legal' });

    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'waiting');
    assert.equal(res.body.waitingOn, 'Legal');
  });

  // Validated before the write: a refusal must not leave the task reopened in
  // its old bucket with the requested move silently skipped.
  it('reopening into waiting without a blocker is refused and the task stays closed', async () => {
    const uuid = await completed('waiting needs blocker');

    const rest = await ctx.api.reopen(uuid, { bucket: 'waiting' });
    const mcp = await ctx.mcp.reopenTaskExpectingError({ uuid, bucket: 'waiting' });

    const [stored] = await ctx.mcp.getTask({ uuid });
    assert.equal(rest.status, 400);
    assert.equal(mcp.isError, true);
    assert.equal(stored.status, 'completed');
  });

  it('an unknown uuid is a not-found on both transports', async () => {
    const rest = await ctx.api.reopen(UNKNOWN_UUID);
    const mcp = await ctx.mcp.reopenTaskExpectingError({ uuid: UNKNOWN_UUID });

    assert.equal(rest.status, 404);
    assert.equal(mcp.isError, true);
  });

  // Same idempotent reading as complete_task: a task that is already open IS
  // open, so asking again is a success that changes nothing.
  it('reopening a pending task succeeds and changes nothing', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'already open', tags: ['next'] });

    const res = await ctx.api.reopen(uuid);

    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'next');
  });

  it('the event log records the reopen', async () => {
    const uuid = await completed('event log reopen');

    await ctx.api.reopen(uuid);

    const types = (await ctx.api.events({ task_id: uuid })).body.map((e) => e.type);
    assert.ok(types.includes('reopened'), `expected a reopened event, got ${types}`);
  });
});
