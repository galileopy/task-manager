// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// A started task is "In Progress", and that is its whole state — it must not
// also read as someday or sit deferred in the tickler. So parking a started task
// is refused until it is stopped.
//
// The legacy dashboard routes already enforced this; PATCH /tasks/:id and
// clarify_task did not, which let a task be both started and someday (still
// pinned under In progress), and set_tickler could make a started task vanish from
// every list. The rule now lives in TaskService, so both transports share it.
//
// `next` is deliberately still allowed: it is the bucket a started task belongs
// to, so promoting one is not "parking" it.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('re-bucketing a started task', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  async function startedTask(description) {
    const cap = await ctx.mcp.capture(description);
    await ctx.mcp.clarify({ uuid: cap.uuid, bucket: 'next' });
    const t = await ctx.mcp.startTask(cap.uuid);
    assert.ok(t.start, 'arranged as started');
    return t;
  }

  it('REST PATCH to someday is refused', async () => {
    const t = await startedTask('rest patch started to someday');
    const res = await ctx.api.patchTask(t.uuid, { status: 'someday' });
    assert.equal(res.status, 400, `expected a refusal, got ${res.status}`);
  });

  it('REST PATCH to waiting is refused', async () => {
    const t = await startedTask('rest patch started to waiting');
    const res = await ctx.api.patchTask(t.uuid, { status: 'waiting', waitingOn: 'Legal' });
    assert.equal(res.status, 400);
  });

  it('REST deferUntil is refused', async () => {
    const t = await startedTask('rest defer started');
    const res = await ctx.api.patchTask(t.uuid, { deferUntil: '2099-01-01' });
    assert.equal(res.status, 400);
  });

  it('MCP clarify to someday is refused', async () => {
    const t = await startedTask('mcp clarify started to someday');
    const res = await ctx.mcp.clarifyExpectingError({ uuid: t.uuid, bucket: 'someday' });
    assert.equal(res.isError, true);
  });

  it('MCP tickle is refused rather than making it vanish', async () => {
    const t = await startedTask('mcp tickle started');
    const res = await ctx.mcp.setTicklerExpectingError(t.uuid, '2099-01-01');
    assert.equal(res.isError, true);

    // And it is still where it was, not lost.
    const dash = (await ctx.api.dashboard()).body;
    assert.ok(dash.inProgress.tasks.some((r) => r.uuid === t.uuid), 'still in progress');
  });

  it('someday via REST stays refused on a started task', async () => {
    const t = await startedTask('rest someday started');
    const res = await ctx.api.someday(t.uuid);
    assert.equal(res.status, 400);
  });

  // The escape hatch has to work: stop, then park.
  it('stopping first allows the move', async () => {
    const t = await startedTask('stop then park');
    await ctx.mcp.stopTask(t.uuid);
    const res = await ctx.api.patchTask(t.uuid, { status: 'someday' });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'someday');
  });

  // Promoting a started task to `next` is not parking it — that is the bucket it
  // already belongs to, and Done/Drop must keep working while started.
  it('next, done and drop still work on a started task', async () => {
    const a = await startedTask('started to next');
    const toNext = await ctx.api.patchTask(a.uuid, { status: 'next' });
    assert.equal(toNext.status, 200);

    const b = await startedTask('started then done');
    assert.equal((await ctx.api.done(b.uuid)).status, 200);

    const c = await startedTask('started then dropped');
    assert.equal((await ctx.api.drop(c.uuid)).status, 200);
  });

  // An edit that isn't a bucket move must not be caught by the guard.
  it('an unrelated edit to a started task is allowed', async () => {
    const t = await startedTask('started then annotated');
    const res = await ctx.api.patchTask(t.uuid, { projectId: 'admin' });
    assert.equal(res.status, 200);
    assert.equal(res.body.projectId, 'admin');
  });
});
