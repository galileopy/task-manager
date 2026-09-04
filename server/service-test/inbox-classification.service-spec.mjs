// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The GTD inbox is one classification, read the same way on every surface.
//
// A pending task with no GTD-state tag is inbox — whether it is bare or carries
// only topic tags. The REST route (statusOf's fallthrough) already read it that
// way, but the dashboard partition gated its fallthrough on `tags.size === 0`,
// so a task with only a topic tag fell into no bucket and vanished from the
// dashboard while still showing under GET /api/v1/tasks/inbox (bug 1e131cf6).
//
// These pin the invariant the fix enforces: one classifier (TaskService.inbox /
// classifyState) behind all three surfaces — the dashboard inbox bucket, the
// REST /tasks/inbox route, and the list_inbox MCP tool — so they cannot drift.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('inbox classification is one reading across every surface', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const inboxUuidsOnDashboard = async () => {
    const res = await ctx.api.dashboard();
    assert.equal(res.status, 200);
    return res.body.states.inbox.map((t) => t.uuid);
  };
  const inboxIdsOverRest = async () => {
    const res = await ctx.api.inbox();
    assert.equal(res.status, 200);
    return res.body.items.map((t) => t.id);
  };
  const inboxUuidsOverMcp = async () => (await ctx.mcp.listInbox()).map((t) => t.uuid);

  // The bug's exact shape: a topic tag, no state tag. It used to fall through
  // the dashboard partition into nowhere.
  it('a pending task with only a topic tag lands in the dashboard inbox bucket', async () => {
    const t = await ctx.mcp.addTask({ description: 'buy stamps', tags: ['errand'] });

    assert.ok((await inboxUuidsOnDashboard()).includes(t.uuid),
      'topic-tagged task must appear in the dashboard inbox, not vanish');
  });

  it('a bare pending task with no tags at all is inbox on the dashboard too', async () => {
    const t = await ctx.mcp.addTask({ description: 'untagged capture' });

    assert.ok((await inboxUuidsOnDashboard()).includes(t.uuid));
  });

  // The parity the fix delivers: the three surfaces read the SAME inbox set.
  it('dashboard, REST and MCP report the identical inbox set', async () => {
    const topic = await ctx.mcp.addTask({ description: 'topic only', tags: ['errand'] });
    const bare = await ctx.mcp.addTask({ description: 'bare capture' });
    const captured = await ctx.mcp.capture('proper inbox drop');
    // Not inbox — must be absent from all three.
    await ctx.mcp.addTask({ description: 'a next action', tags: ['next'] });
    await ctx.mcp.clarify({ uuid: (await ctx.mcp.capture('someday item')).uuid, bucket: 'someday' });

    const dash = new Set(await inboxUuidsOnDashboard());
    const rest = new Set(await inboxIdsOverRest());
    const mcp = new Set(await inboxUuidsOverMcp());

    const expected = [topic.uuid, bare.uuid, captured.uuid].sort();
    assert.deepEqual([...dash].sort(), expected, 'dashboard inbox set');
    assert.deepEqual([...rest].sort(), expected, 'REST inbox set');
    assert.deepEqual([...mcp].sort(), expected, 'MCP inbox set');
  });

  // A still-asleep tickler (return date in the future, held in `due` so the row
  // stays status:pending) is NOT inbox on any surface — same rule as the REST
  // parity test in gtd-verbs.
  it('a future due-only tickler is excluded from the inbox everywhere', async () => {
    const asleep = await ctx.mcp.addTask({ description: 'future tickler', tags: ['tick'], due: '2099-01-01' });
    const awake = await ctx.mcp.addTask({ description: 'woken tickler', tags: ['tick'], due: '2020-01-01' });

    for (const [surface, uuids] of [
      ['dashboard', await inboxUuidsOnDashboard()],
      ['REST', await inboxIdsOverRest()],
      ['MCP', await inboxUuidsOverMcp()],
    ]) {
      assert.equal(uuids.includes(asleep.uuid), false, `${surface}: future tickler hidden`);
      assert.equal(uuids.includes(awake.uuid), true, `${surface}: elapsed tickler shown`);
    }
  });
});
