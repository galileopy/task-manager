// Leaving the tickler. A future `wait` takes a task out of TW's pending set, so
// anything that re-buckets a deferred task must clear the defer or the task
// stays invisible on every list — it was a one-way door reachable from all three
// transports.
//
// The rule: an explicit bucket move ends the deferral (clears `wait` and the
// `tick` tag). `due` is only cleared when it mirrors `wait`, which is tickle's
// own signature — a task carrying a real deadline keeps it.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('leaving the tickler', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const FUTURE = '2099-01-01';

  // A task parked in the tickler: +tick, wait and due both on the return date.
  async function deferred(description) {
    const cap = await ctx.mcp.gtdCapture(description);
    const t = await ctx.mcp.setTickler(cap.uuid, FUTURE);
    assert.ok(t.wait, 'arranged with a wait date');
    assert.ok(t.tags.includes('tick'), 'arranged with +tick');
    return t;
  }

  // Where the dashboard would show it, or nowhere.
  async function bucketsOn(uuid) {
    const dash = (await ctx.api.dashboard()).body;
    const found = Object.entries(dash.states)
      .filter(([, rows]) => rows.some((r) => r.uuid === uuid))
      .map(([bucket]) => bucket);
    if (dash.inProgress.tasks.some((r) => r.uuid === uuid)) found.push('inProgress');
    return found;
  }

  it('a deferred task starts out only in the tickler', async () => {
    const t = await deferred('tickler start state');
    assert.deepEqual(await bucketsOn(t.uuid), ['tickler'], 'tickler bucket only');
  });

  it('REST PATCH status=next surfaces it in next', async () => {
    const t = await deferred('rest patch out of tickler');
    const res = await ctx.api.patchTask(t.uuid, { status: 'next' });
    assert.equal(res.status, 200);
    assert.deepEqual(await bucketsOn(t.uuid), ['next']);
  });

  it('legacy POST /next surfaces it in next', async () => {
    const t = await deferred('legacy next out of tickler');
    const res = await ctx.api.next(t.uuid);
    assert.equal(res.status, 200);
    assert.deepEqual(await bucketsOn(t.uuid), ['next']);
  });

  it('legacy POST /someday surfaces it in someday', async () => {
    const t = await deferred('legacy someday out of tickler');
    const res = await ctx.api.someday(t.uuid);
    assert.equal(res.status, 200);
    assert.deepEqual(await bucketsOn(t.uuid), ['someday']);
  });

  it('MCP clarify surfaces it in the target bucket', async () => {
    const t = await deferred('mcp clarify out of tickler');
    const done = await ctx.mcp.gtdClarify({ uuid: t.uuid, bucket: 'someday' });
    assert.equal(done.tags.includes('tick'), false, 'tick dropped');
    assert.ok(!done.wait, 'wait cleared');
    assert.deepEqual(await bucketsOn(t.uuid), ['someday']);
  });

  it('clearing the defer (Activate now) drops the tickle due date too', async () => {
    const t = await deferred('activate now');
    const res = await ctx.api.patchTask(t.uuid, { deferUntil: null });
    assert.equal(res.status, 200);
    assert.ok(!res.body.deferUntil, 'defer cleared');
    assert.ok(!res.body.dueAt, `tickle due dropped, got ${JSON.stringify(res.body.dueAt)}`);
  });

  // The safety rail on the above: `due` is a real deadline field that tickle
  // merely reuses. Only a due that mirrors `wait` is treated as tickle's own.
  it('a real deadline survives leaving the tickler', async () => {
    const cap = await ctx.mcp.gtdCapture('deferred with a real deadline');
    await ctx.api.patchTask(cap.uuid, { dueAt: '2030-06-01T00:00:00.000Z' });
    await ctx.api.patchTask(cap.uuid, { deferUntil: FUTURE });

    const res = await ctx.api.patchTask(cap.uuid, { status: 'next' });
    assert.equal(res.status, 200);
    assert.ok(res.body.dueAt?.startsWith('2030-06'), `deadline kept, got ${res.body.dueAt}`);
    assert.deepEqual(await bucketsOn(cap.uuid), ['next']);
  });

  // Deferring still composes with a bucket: `+someday +tick` is a valid pair
  // (tick is a marker on top of a state, not a competing state). Only an
  // explicit bucket MOVE ends the deferral.
  it('deferring a bucketed task keeps the bucket', async () => {
    const cap = await ctx.mcp.gtdCapture('someday plus tickle');
    await ctx.mcp.gtdClarify({ uuid: cap.uuid, bucket: 'someday' });
    const res = await ctx.api.patchTask(cap.uuid, { deferUntil: FUTURE });
    assert.equal(res.status, 200);

    const all = await ctx.mcp.listTasks({ status: 'all' });
    const rows = Array.isArray(all) ? all : (all.tasks ?? []);
    const row = rows.find((r) => r.uuid === cap.uuid);
    assert.ok(row.tags.includes('someday'), 'bucket kept');
    assert.ok(row.tags.includes('tick'), 'and deferred');
  });

  // Asking for a bucket AND a defer in one PATCH: the explicit defer is the more
  // specific instruction, so it wins over the bucket move's implicit clear.
  it('a PATCH carrying both a status and a deferUntil stays deferred', async () => {
    const cap = await ctx.mcp.gtdCapture('bucket and defer together');
    const res = await ctx.api.patchTask(cap.uuid, { status: 'next', deferUntil: FUTURE });
    assert.equal(res.status, 200);
    assert.ok(res.body.deferUntil, 'defer applied, not cancelled by the bucket move');
    assert.deepEqual(await bucketsOn(cap.uuid), ['tickler']);
  });
});
