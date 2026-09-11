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

// The mirror direction: starting a task that is PARKED. The guard above only
// covered park-a-started-task, so start_task left the parking tag in place and
// the task read as both In Progress and waiting/someday/deferred — the same
// two-states-at-once the rule forbids, reached from the other side.
//
// Starting is the strongest statement that a task is not parked, so the parking
// is cleared rather than refused: the task is promoted to `next`, its blocker
// and its defer date dropped, and then started.
describe('starting a parked task', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  async function captured(description, bucket, extra = {}) {
    const cap = await ctx.mcp.capture(description);
    if (bucket) await ctx.mcp.clarify({ uuid: cap.uuid, bucket, ...extra });
    return cap.uuid;
  }

  it('MCP start_task promotes a waiting task to next and drops its blocker', async () => {
    const uuid = await captured('mcp start waiting', 'waiting', { waitingOn: 'Legal' });
    const started = await ctx.mcp.startTask(uuid);

    assert.ok(started.start, 'started');
    assert.ok(started.tags.includes('next'), `expected next, got ${started.tags}`);
    assert.ok(!started.tags.includes('waiting'), 'waiting tag cleared');
    assert.ok(!started.waitingon, `expected no blocker, got ${started.waitingon}`);
  });

  it('REST start promotes a waiting task and the dashboard shows it once', async () => {
    const uuid = await captured('rest start waiting', 'waiting', { waitingOn: 'Legal' });
    const res = await ctx.api.start(uuid);

    const dash = (await ctx.api.dashboard()).body;
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'next');
    assert.equal(res.body.waitingOn, null);
    assert.ok(dash.inProgress.tasks.some((r) => r.uuid === uuid), 'in progress');
    assert.ok(!dash.states.waiting.some((r) => r.uuid === uuid), 'no longer waiting');
  });

  it('REST start promotes a someday task to next', async () => {
    const uuid = await captured('rest start someday', 'someday');
    const res = await ctx.api.start(uuid);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'next');
  });

  it('MCP start_task promotes an inbox task to next', async () => {
    const uuid = await captured('mcp start inbox', null);
    const started = await ctx.mcp.startTask(uuid);
    assert.ok(started.tags.includes('next'), `expected next, got ${started.tags}`);
    assert.ok(!started.tags.includes('in'), 'inbox tag cleared');
  });

  it('starting a deferred task wakes it out of the tickler', async () => {
    const uuid = await captured('start deferred', 'next');
    await ctx.mcp.setTickler(uuid, '2099-01-01');

    const res = await ctx.api.start(uuid);

    const tickler = (await ctx.api.tickler()).body;
    const dash = (await ctx.api.dashboard()).body;
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'next');
    assert.equal(res.body.deferUntil, null, 'defer date cleared');
    assert.ok(!tickler.some((r) => r.id === uuid), 'out of the tickler');
    assert.ok(dash.inProgress.tasks.some((r) => r.uuid === uuid), 'in progress');
  });

  // The promotion is a bucket move, so the event log has to carry it — a start
  // that silently re-buckets would leave the task's history with a gap.
  it('the event log records the promotion alongside the start', async () => {
    const uuid = await captured('event log start waiting', 'waiting', { waitingOn: 'Legal' });
    await ctx.api.start(uuid);

    const types = (await ctx.api.events({ task_id: uuid })).body.map((e) => e.type);
    assert.ok(types.includes('started'), `expected a started event, got ${types}`);
    assert.ok(types.includes('status_changed'), `expected a status_changed event, got ${types}`);
  });

  // The common case must stay a plain timer toggle: nothing to unpark, nothing
  // else touched.
  it('starting a next task changes nothing but the timer', async () => {
    const uuid = await captured('start next', 'next');

    const started = await ctx.mcp.startTask(uuid);

    const stored = (await ctx.api.getTask(uuid)).body;
    assert.ok(started.start, 'started');
    assert.deepEqual(started.tags, ['next']);
    assert.equal(stored.status, 'next');
    assert.equal(stored.deferUntil, null);
    assert.equal(stored.waitingOn, null);
  });
});
