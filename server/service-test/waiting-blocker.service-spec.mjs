// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The waiting-blocker invariant: `waitingon` only carries meaning while the
// task is tagged `waiting`. Any write that takes the `waiting` tag off must
// clear the field too, or the task keeps a stale "waiting on X" chip after it
// has left the waiting bucket (the UI reads waitingon, not the tag).
//
// The clear is implicit: it fires when the tag comes off and the write says
// nothing about the blocker. A write that NAMES a blocker while the task ends up
// outside the bucket is a different thing — a contradiction the caller wrote —
// and is rejected rather than silently trimmed, because an explicit value that
// vanishes without a word looks exactly like a dropped parameter.
//
// The rule lives in TaskService.modify — the one place the final tag set is
// resolved — so every caller inherits it. These specs pin it on BOTH transports
// and through each verb that re-buckets: modify, clarify, tickle, and the
// /api/v1 PATCH.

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
    const captured = await ctx.mcp.capture(description);
    const t = await ctx.mcp.clarify({ uuid: captured.uuid, bucket: 'waiting', waitingOn: who });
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

  it('MCP modify: an explicit waitingon is kept when the task stays waiting', async () => {
    const t = await waitingTask('mcp explicit blocker kept');
    const done = await ctx.mcp.modifyTask({ uuid: t.uuid, waitingon: 'Finance', addTags: ['focus'] });
    assert.ok(done.tags.includes('waiting'), 'still waiting');
    assert.equal(done.waitingon, 'Finance', 'caller intent respected');
  });

  // Naming a blocker while leaving the bucket is contradictory. Silently
  // dropping the field made the call read as success with one param lost, so it
  // is rejected — and the task is left exactly as it was.
  it('MCP modify: an explicit waitingon with the waiting tag removed is rejected', async () => {
    const t = await waitingTask('mcp explicit blocker vs removeTags');
    const res = await ctx.mcp.modifyTaskExpectingError({
      uuid: t.uuid,
      removeTags: ['waiting'],
      waitingon: 'Finance',
    });
    assert.equal(res.isError, true, 'rejected');
    assert.match(res.text, /waitingon/, 'names the field');
    assert.match(res.text, /waiting/, 'names the bucket');
    const [after] = await ctx.mcp.getTask({ uuid: t.uuid });
    assert.ok(after.tags.includes('waiting'), 'task untouched');
    assert.equal(after.waitingon, 'Legal', 'blocker untouched');
  });

  it('MCP modify: an explicit waitingon with a replacement tag set lacking waiting is rejected', async () => {
    const t = await waitingTask('mcp explicit blocker vs tags');
    const res = await ctx.mcp.modifyTaskExpectingError({
      uuid: t.uuid,
      tags: ['next', 'focus'],
      waitingon: 'Finance',
    });
    assert.equal(res.isError, true, 'rejected');
    const [after] = await ctx.mcp.getTask({ uuid: t.uuid });
    assert.deepEqual([...after.tags].sort(), ['waiting'], 'tags untouched');
    assert.equal(after.waitingon, 'Legal', 'blocker untouched');
  });

  // The same contradiction without any tag change: the task is not waiting and
  // the write does not make it so. Accepting it would create the very stale
  // state the clear exists to prevent.
  it('MCP modify: an explicit waitingon on a task outside the bucket is rejected', async () => {
    const t = await ctx.mcp.capture('mcp blocker on inbox item');
    const res = await ctx.mcp.modifyTaskExpectingError({ uuid: t.uuid, waitingon: 'Finance' });
    assert.equal(res.isError, true, 'rejected');
    const [after] = await ctx.mcp.getTask({ uuid: t.uuid });
    assert.ok(!after.waitingon, 'no blocker written');
  });

  // The tag can come on in the same write, on either transport.
  it('MCP modify: waitingon alongside a replacement tag set that adds waiting is kept', async () => {
    const t = await ctx.mcp.capture('mcp tags into waiting');
    const done = await ctx.mcp.modifyTask({ uuid: t.uuid, tags: ['waiting'], waitingon: 'Finance' });
    assert.deepEqual([...done.tags].sort(), ['waiting']);
    assert.equal(done.waitingon, 'Finance');
  });

  it('REST PATCH: a blocker sent alongside a non-waiting status is a 400', async () => {
    const t = await waitingTask('rest contradictory patch');
    const res = await ctx.api.patchTask(t.uuid, { status: 'next', waitingOn: 'Erin' });
    assert.equal(res.status, 400);
    const [after] = await ctx.mcp.getTask({ uuid: t.uuid });
    assert.ok(after.tags.includes('waiting'), 'task untouched');
    assert.equal(after.waitingon, 'Legal', 'blocker untouched');
  });

  it('REST PATCH: a blocker alone on a task outside the bucket is a 400', async () => {
    const t = await ctx.mcp.capture('rest blocker on inbox item');
    const res = await ctx.api.patchTask(t.uuid, { waitingOn: 'Erin' });
    assert.equal(res.status, 400);
  });

  // The edit forms send every field on save, so leaving the bucket arrives as
  // `status: next` plus an explicit `waitingOn: null`. That is a clear, not a
  // contradiction, and must keep working.
  it('REST PATCH: status off waiting with waitingOn null clears the blocker', async () => {
    const t = await waitingTask('rest patch explicit null');
    const res = await ctx.api.patchTask(t.uuid, { status: 'next', waitingOn: null });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'next');
    assert.ok(!res.body.waitingOn, 'waitingOn cleared');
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
    const done = await ctx.mcp.clarify({ uuid: t.uuid, bucket: 'next' });
    assert.deepEqual([...done.tags].sort(), ['next']);
    assert.ok(!done.waitingon, 'waitingon cleared');
  });

  it('MCP clarify: re-clarifying into waiting still records the blocker', async () => {
    const t = await waitingTask('mcp clarify stays waiting');
    const done = await ctx.mcp.clarify({ uuid: t.uuid, bucket: 'waiting', waitingOn: 'Ops' });
    assert.equal(done.waitingon, 'Ops');
  });

  // Deferring is not leaving the bucket: a task blocked on Legal is still
  // blocked on Legal while it sleeps, so `+tick` layers on and the blocker
  // stays. The invariant the clear protects — waitingon only ever on a task
  // tagged waiting — holds either way, and holds more plainly this way.
  it('MCP tickle: deferring keeps the waiting bucket and its blocker', async () => {
    const t = await waitingTask('mcp tickle away');
    const done = await ctx.mcp.setTickler(t.uuid, '2099-01-01');
    assert.ok(done.tags.includes('waiting'), 'still waiting');
    assert.ok(done.tags.includes('tick'), 'and now deferred');
    assert.equal(done.waitingon, 'Legal', 'blocker kept');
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
    const res = await ctx.api.clarify({ uuid: t.uuid, bucket: 'someday' });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'someday');
    assert.ok(!res.body.waitingOn, 'waitingOn cleared');
  });

  // someday must drop `waiting` rather than stack on top of it (the GTD buckets
  // are mutually exclusive), and clear the blocker with it — the same service
  // invariant the PATCH-next and clarify cases above check, exercised through
  // the someday re-bucket.
  it('REST PATCH status=someday clears the blocker', async () => {
    const t = await waitingTask('rest someday clears blocker');
    const res = await ctx.api.someday(t.uuid);
    assert.equal(res.status, 200);
    assert.ok(!res.body.waitingOn, 'waitingOn cleared');
  });

  it('REST PATCH status=someday drops the waiting tag', async () => {
    const t = await waitingTask('rest someday single state');
    const res = await ctx.api.someday(t.uuid);
    assert.equal(res.status, 200);
    const [tw] = await ctx.mcp.listTasks({ search: 'rest someday single state', status: 'all' });
    const tags = [...tw.tags].sort();
    assert.equal(tags.includes('waiting'), false, `waiting dropped, got ${tags.join(',')}`);
    assert.ok(tags.includes('someday'), 'filed under someday');
  });
});
