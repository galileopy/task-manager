// The waiting-blocker invariant: `waitingon` only carries meaning while the
// task is tagged `waiting`. Any write that takes the `waiting` tag off must
// clear the field too, or the task keeps a stale "waiting on X" chip after it
// has left the waiting bucket (the UI reads waitingon, not the tag).
//
// The rule lives in TaskService.modify — the one place the final tag set is
// resolved — so every caller inherits it. These specs pin it on BOTH transports
// and through each verb that re-buckets: modify, clarify, tickle, and the
// /api/v1 PATCH + legacy dashboard routes.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('waiting blocker is cleared when the waiting tag comes off', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  // Arrange helper: a task parked in the waiting bucket with a named blocker.
  // Goes in through clarify because add_task takes no `waitingon`.
  async function waitingTask(description, who = 'Legal') {
    const captured = await ctx.mcp.gtdCapture(description);
    const t = await ctx.mcp.gtdClarify({ uuid: captured.uuid, bucket: 'waiting', waitingOn: who });
    assert.equal(t.waitingon, who, 'arranged with a blocker');
    assert.ok(t.tags.includes('waiting'), 'arranged in the waiting bucket');
    return t;
  }

  it('MCP modify: removing the waiting tag clears waitingon', async () => {
    const t = await waitingTask('mcp modify off waiting');
    const done = await ctx.mcp.modifyTask({
      uuid: t.uuid,
      addTags: ['next'],
      removeTags: ['waiting'],
    });
    assert.equal(done.tags.includes('waiting'), false, 'tag removed');
    assert.ok(!done.waitingon, `waitingon cleared, got ${JSON.stringify(done.waitingon)}`);
  });

  it('MCP modify: replacing the tag set without waiting clears waitingon', async () => {
    const t = await waitingTask('mcp tags replace');
    const done = await ctx.mcp.modifyTask({ uuid: t.uuid, tags: ['next'] });
    assert.deepEqual([...done.tags].sort(), ['next']);
    assert.ok(!done.waitingon, 'waitingon cleared');
  });

  // An explicit blocker only wins while the task stays in the bucket. Asking to
  // leave waiting *and* name a blocker is contradictory, and honouring the field
  // would rebuild exactly the stale state this rule exists to prevent.
  it('MCP modify: an explicit waitingon is kept when the task stays waiting', async () => {
    const t = await waitingTask('mcp explicit blocker kept');
    const done = await ctx.mcp.modifyTask({ uuid: t.uuid, waitingon: 'Finance', addTags: ['focus'] });
    assert.ok(done.tags.includes('waiting'), 'still waiting');
    assert.equal(done.waitingon, 'Finance', 'caller intent respected');
  });

  it('MCP modify: an explicit waitingon loses when the waiting tag comes off', async () => {
    const t = await waitingTask('mcp explicit blocker dropped');
    const done = await ctx.mcp.modifyTask({
      uuid: t.uuid,
      removeTags: ['waiting'],
      waitingon: 'Finance',
    });
    // `waiting` was the only tag, so Taskwarrior omits `tags` entirely rather
    // than reporting an empty array.
    assert.equal((done.tags ?? []).includes('waiting'), false, 'tag removed');
    assert.ok(!done.waitingon, `invariant wins, got ${JSON.stringify(done.waitingon)}`);
  });

  // The /api/v1 contract lets these two fields be set independently, so the
  // combination is reachable even though no client currently sends it.
  it('REST PATCH: a blocker sent alongside a non-waiting status is dropped', async () => {
    const t = await waitingTask('rest contradictory patch');
    const res = await ctx.api.patchTask(t.uuid, { status: 'next', waitingOn: 'Erin' });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'next');
    assert.ok(!res.body.waitingOn, `waitingOn dropped, got ${JSON.stringify(res.body.waitingOn)}`);
  });

  // The guard rail: a write that touches no tags must not wipe the blocker.
  it('MCP modify: a non-tag write leaves waitingon alone', async () => {
    const t = await waitingTask('mcp untouched blocker');
    const done = await ctx.mcp.modifyTask({ uuid: t.uuid, project: 'admin' });
    assert.equal(done.project, 'admin');
    assert.equal(done.waitingon, 'Legal', 'blocker survives an unrelated write');
  });

  it('MCP modify: staying in waiting keeps the blocker', async () => {
    const t = await waitingTask('mcp stays waiting');
    const done = await ctx.mcp.modifyTask({ uuid: t.uuid, addTags: ['focus'] });
    assert.ok(done.tags.includes('waiting'), 'still waiting');
    assert.equal(done.waitingon, 'Legal', 'blocker kept');
  });

  it('MCP clarify: moving to another bucket clears waitingon', async () => {
    const t = await waitingTask('mcp clarify to next');
    const done = await ctx.mcp.gtdClarify({ uuid: t.uuid, bucket: 'next' });
    assert.deepEqual([...done.tags].sort(), ['next']);
    assert.ok(!done.waitingon, 'waitingon cleared');
  });

  it('MCP clarify: re-clarifying into waiting still records the blocker', async () => {
    const t = await waitingTask('mcp clarify stays waiting');
    const done = await ctx.mcp.gtdClarify({ uuid: t.uuid, bucket: 'waiting', waitingOn: 'Ops' });
    assert.equal(done.waitingon, 'Ops');
  });

  it('MCP tickle: deferring clears waitingon', async () => {
    const t = await waitingTask('mcp tickle away');
    const done = await ctx.mcp.setTickler(t.uuid, '2099-01-01');
    assert.ok(!done.waitingon, 'waitingon cleared');
  });

  it('REST PATCH: status off waiting clears the blocker', async () => {
    const t = await waitingTask('rest patch to next');
    const res = await ctx.api.patchTask(t.uuid, { status: 'next' });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'next');
    assert.ok(!res.body.waitingOn, `waitingOn cleared, got ${JSON.stringify(res.body.waitingOn)}`);
  });

  it('REST PATCH: status waiting with a new blocker replaces it', async () => {
    const t = await waitingTask('rest patch new blocker');
    const res = await ctx.api.patchTask(t.uuid, { status: 'waiting', waitingOn: 'Ops' });
    assert.equal(res.status, 200);
    assert.equal(res.body.waitingOn, 'Ops');
  });

  it('REST PATCH: an unrelated field leaves the blocker alone', async () => {
    const t = await waitingTask('rest patch unrelated');
    const res = await ctx.api.patchTask(t.uuid, { projectId: 'admin' });
    assert.equal(res.status, 200);
    assert.equal(res.body.waitingOn, 'Legal', 'blocker survives');
  });

  it('REST clarify: another bucket clears the blocker', async () => {
    const t = await waitingTask('rest clarify to someday');
    const res = await ctx.api.gtdClarify({ uuid: t.uuid, bucket: 'someday' });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'someday');
    assert.ok(!res.body.waitingOn, 'waitingOn cleared');
  });

  // The legacy dashboard write routes strip the waiting tag too, so they must
  // honour the same invariant.
  it('legacy POST /tasks/:uuid/next clears the blocker', async () => {
    const t = await waitingTask('legacy next');
    const res = await ctx.api.next(t.uuid);
    assert.equal(res.status, 200);
    assert.ok(!res.body.task.waitingon, 'waitingon cleared');
  });

  it('legacy POST /tasks/:uuid/someday clears the blocker', async () => {
    const t = await waitingTask('legacy someday');
    const res = await ctx.api.someday(t.uuid);
    assert.equal(res.status, 200);
    assert.ok(!res.body.task.waitingon, 'waitingon cleared');
  });

  // The GTD buckets are mutually exclusive, so someday must drop `waiting`
  // rather than stack on top of it. This is what let the stale blocker through
  // the legacy route: the tag stayed, so the clear above never fired.
  it('legacy POST /tasks/:uuid/someday drops the waiting tag', async () => {
    const t = await waitingTask('legacy someday single state');
    const res = await ctx.api.someday(t.uuid);
    assert.equal(res.status, 200);
    const tags = [...res.body.task.tags].sort();
    assert.equal(tags.includes('waiting'), false, `waiting dropped, got ${tags.join(',')}`);
    assert.ok(tags.includes('someday'), 'filed under someday');
  });
});
