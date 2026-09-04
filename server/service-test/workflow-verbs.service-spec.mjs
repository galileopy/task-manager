// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The workflow verbs — capture → clarify → tickle — driven against a live
// instance + real store, on BOTH transports (the capture_task / clarify_task /
// set_tickler tools and their POST /api/v1/tasks/* twins). The semantics live
// in TaskService; these assert the encoded GTD rules: capture is a
// decision-free +in drop, clarify swaps the bucket tag (clearing the others),
// and tickle parks the task with +tick and a future wait so it leaves the
// pending set.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('workflow verbs (capture / clarify / tickle)', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('capture drops a decision-free +in task (MCP)', async () => {
    const t = await ctx.mcp.capture('call the dentist');
    assert.equal(t.description, 'call the dentist');
    assert.deepEqual([...t.tags].sort(), ['in']);
    assert.equal(t.project ?? null, null);
  });

  it('clarify moves +in into a bucket, clearing the inbox tag (MCP)', async () => {
    const t = await ctx.mcp.capture('draft the memo');
    const done = await ctx.mcp.clarify({ uuid: t.uuid, bucket: 'next', project: 'writing' });
    assert.deepEqual([...done.tags].sort(), ['next']);
    assert.equal(done.project, 'writing');
  });

  it('clarify to waiting records the blocker (MCP)', async () => {
    const t = await ctx.mcp.capture('await legal review');
    const done = await ctx.mcp.clarify({ uuid: t.uuid, bucket: 'waiting', waitingOn: 'Legal' });
    assert.deepEqual([...done.tags].sort(), ['waiting']);
    assert.equal(done.waitingon, 'Legal');
  });

  it('tickle parks the task with +tick and a future wait (MCP)', async () => {
    const t = await ctx.mcp.capture('renew the license');
    const done = await ctx.mcp.setTickler(t.uuid, '2099-01-01');
    assert.ok([...done.tags].includes('tick'), 'carries +tick');
    // The bucket tag rides along: `+tick` marks a deferral on top of a state
    // rather than replacing it, so this captured item is still `+in` and comes
    // back to the inbox — not to a bucket nothing filed it in.
    assert.ok([...done.tags].includes('in'), 'bucket kept');
    // A future wait parks the task out of the active set; the raw TW row carries
    // the wait date it will return on.
    assert.ok(done.wait, 'wait date set');
  });

  it('both tickle surfaces produce the same deferred shape', async () => {
    const viaMcp = await ctx.mcp.capture('tickle via mcp');
    const viaRest = await ctx.mcp.capture('tickle via rest');

    await ctx.mcp.setTickler(viaMcp.uuid, '2099-01-01');
    await ctx.api.setTickler(viaRest.uuid, '2099-01-01');

    const shape = (tw) => ({
      tick: [...tw.tags].includes('tick'),
      stateTags: ['in', 'next', 'waiting', 'someday'].filter((g) => tw.tags.includes(g)),
      wait: tw.wait,
      due: tw.due,
    });
    const rows = await Promise.all(
      [viaMcp, viaRest].map(async (t) => {
        const [tw] = await ctx.mcp.listTasks({ search: t.description, status: 'all' });
        return shape(tw);
      }),
    );
    assert.deepEqual(rows[1], rows[0], 'REST matches MCP');
  });

  // Parity with the dashboard partition: GET /api/v1/tasks/inbox must hide a
  // tickler whose return date lives in `due` rather than `wait`, since a
  // due-only tickler is still status:pending and reads as inbox.
  it('REST inbox hides a tickler whose due date is still in the future', async () => {
    const asleep = await ctx.mcp.addTask({
      description: 'rest sleeping tickler',
      tags: ['tick'],
      due: '2099-01-01',
    });
    const awake = await ctx.mcp.addTask({
      description: 'rest woken tickler',
      tags: ['tick'],
      due: '2020-01-01',
    });

    const res = await ctx.api.inbox();
    assert.equal(res.status, 200);
    const ids = res.body.items.map((t) => t.id);
    assert.equal(ids.includes(asleep.uuid), false, 'future tickler hidden');
    assert.equal(ids.includes(awake.uuid), true, 'elapsed tickler visible');
  });

  it('capture → clarify round-trips through REST too', async () => {
    // The REST record strips the GTD-state tags and exposes the bucket as
    // `status` instead (userTags/statusOf), so assert on status.
    const cap = await ctx.api.capture('rest capture item');
    assert.equal(cap.status, 201);
    assert.equal(cap.body.status, 'inbox');

    const clar = await ctx.api.clarify({ uuid: cap.body.id, bucket: 'someday' });
    assert.equal(clar.status, 200);
    assert.equal(clar.body.status, 'someday');
  });

  it('REST clarify to waiting without waitingOn is rejected', async () => {
    const cap = await ctx.api.capture('needs a blocker');
    const res = await ctx.api.clarify({ uuid: cap.body.id, bucket: 'waiting' });
    assert.equal(res.status, 400);
  });

  it('REST tickle defers the task (returns via wait)', async () => {
    const cap = await ctx.api.capture('rest tickle item');
    const res = await ctx.api.setTickler(cap.body.id, '2099-06-01');
    assert.equal(res.status, 200);
    // deferUntil is set (the exact day can shift by TZ in the ISO round-trip).
    assert.ok(res.body.deferUntil?.startsWith('2099-0'), 'deferred to a 2099 date');
  });
});
