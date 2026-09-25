// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Bulk modify — change many tasks in one call, in two steps: preview a filter
// to see what it matches, then apply a change to the exact uuids previewed.
//
// The apply step takes uuids rather than the filter on purpose. A filter is
// re-evaluated when it runs, so a task created (or re-filed) between preview
// and apply would be changed without anyone having seen it. Each uuid goes
// through the ordinary modify, so every per-task guard still holds, and one
// refusal is reported against its uuid instead of aborting the batch.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

const UNKNOWN_UUID = '00000000-0000-4000-8000-000000000000';
const BULK_LIMIT = 200;

describe('bulk modify: preview a filter, apply to its uuids', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  async function add(description, extra = {}) {
    const { uuid } = await ctx.mcp.addTask({ description, tags: ['next'], ...extra });
    return uuid;
  }

  async function stored(uuid) {
    const [task] = await ctx.mcp.getTask({ uuid });
    return task;
  }

  const byUuid = (results) => Object.fromEntries(results.map((r) => [r.uuid, r]));

  it('MCP preview by project returns the matched uuids and writes nothing', async () => {
    const a = await add('bulk a', { project: 'bulk' });
    const b = await add('bulk b', { project: 'bulk' });
    await add('other', { project: 'elsewhere' });
    const before = await stored(a);

    const rows = await ctx.mcp.previewBulkModify({ project: 'bulk' });

    assert.deepEqual(rows.map((r) => r.uuid).sort(), [a, b].sort());
    assert.deepEqual(Object.keys(rows[0]).sort(), ['description', 'uuid']);
    assert.equal((await stored(a)).modified, before.modified, 'preview must not write');
  });

  it('REST preview by gtdparent returns only that parent\'s children', async () => {
    const parent = await add('parent');
    const child = await add('child');
    await add('unrelated');
    await ctx.mcp.modifyTask({ uuid: child, gtdparent: parent });

    const res = await ctx.api.bulkPreview({ gtdparent: parent });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.map((r) => r.uuid), [child]);
  });

  it('MCP apply changes only the uuids given, even when a new task now matches the filter', async () => {
    const a = await add('apply a', { project: 'bulk' });
    const b = await add('apply b', { project: 'bulk' });
    const previewed = (await ctx.mcp.previewBulkModify({ project: 'bulk' })).map((r) => r.uuid);
    const late = await add('late arrival', { project: 'bulk' });

    const results = await ctx.mcp.bulkModifyTasks({ uuids: previewed, priority: 'H' });

    assert.ok(results.every((r) => r.ok), JSON.stringify(results));
    assert.equal((await stored(a)).priority, 'H');
    assert.equal((await stored(b)).priority, 'H');
    assert.equal((await stored(late)).priority, undefined, 'the late task was never previewed');
  });

  it('REST apply takes the PATCH body field names and logs one bulk_modified event per task', async () => {
    const a = await add('rest a');
    const b = await add('rest b');

    const res = await ctx.api.bulkModify({ uuids: [a, b], status: 'someday' });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.map((r) => [r.ok, r.task.status]), [[true, 'someday'], [true, 'someday']]);
    for (const uuid of [a, b]) {
      const types = (await ctx.api.events({ task_id: uuid })).body.map((e) => e.type);
      assert.deepEqual(types, ['bulk_modified']);
    }
  });

  it('MCP: a guard refusal on one uuid is reported against it while the rest are applied', async () => {
    const blocked = await add('already waiting');
    await ctx.mcp.clarify({ uuid: blocked, bucket: 'waiting', waitingOn: 'Legal' });
    const bare = await add('no blocker');

    const results = byUuid(
      await ctx.mcp.bulkModifyTasks({ uuids: [bare, blocked], addTags: ['waiting'], priority: 'H' }),
    );

    assert.equal(results[bare].ok, false);
    assert.equal(results[bare].code, 'WAITING_NEEDS_BLOCKER');
    assert.equal((await stored(bare)).priority, undefined, 'the refused task is untouched');
    assert.equal(results[blocked].ok, true);
    assert.equal((await stored(blocked)).priority, 'H');
  });

  it('REST: parking a started task is refused for that uuid only', async () => {
    const started = await add('started');
    await ctx.mcp.startTask(started);
    const idle = await add('idle');

    const res = await ctx.api.bulkModify({ uuids: [started, idle], status: 'someday' });

    const results = byUuid(res.body);
    assert.equal(res.status, 200);
    assert.equal(results[started].ok, false);
    assert.equal(results[started].code, 'TASK_STARTED');
    assert.equal(results[idle].task.status, 'someday');
  });

  it('an unknown or non-uuid entry is a per-uuid not-found and the batch carries on', async () => {
    const real = await add('real');
    const other = await add('bystander', { project: 'keep' });

    const results = byUuid(
      await ctx.mcp.bulkModifyTasks({ uuids: [UNKNOWN_UUID, 'project:keep', real], priority: 'L' }),
    );

    assert.equal(results[UNKNOWN_UUID].code, 'TASK_NOT_FOUND');
    assert.equal(results['project:keep'].code, 'TASK_NOT_FOUND', 'never lexed as a filter');
    assert.equal(results[real].ok, true);
    assert.equal((await stored(other)).priority, undefined);
  });

  it('REST reports an unknown uuid per entry too', async () => {
    const real = await add('real rest');

    const res = await ctx.api.bulkModify({ uuids: [UNKNOWN_UUID, real], priority: 'high' });

    const results = byUuid(res.body);
    assert.equal(res.status, 200);
    assert.equal(results[UNKNOWN_UUID].ok, false);
    assert.equal(results[UNKNOWN_UUID].code, 'TASK_NOT_FOUND');
    assert.equal(results[real].ok, true);
  });

  it('an apply carrying no change is refused on both transports', async () => {
    const uuid = await add('no change');

    const rest = await ctx.api.bulkModify({ uuids: [uuid] });
    const mcp = await ctx.mcp.bulkModifyTasksExpectingError({ uuids: [uuid] });

    assert.equal(rest.status, 400);
    assert.equal(mcp.isError, true);
    assert.match(mcp.text, /priority/, 'names the accepted change params');
  });

  it(`more than ${BULK_LIMIT} uuids is refused on both transports`, async () => {
    const uuids = Array.from({ length: BULK_LIMIT + 1 }, () => UNKNOWN_UUID);

    const rest = await ctx.api.bulkModify({ uuids, priority: 'high' });
    const mcp = await ctx.mcp.bulkModifyTasksExpectingError({ uuids, priority: 'H' });

    assert.equal(rest.status, 400);
    assert.equal(mcp.isError, true);
  });

  it('list_tasks and GET /tasks filter by gtdparent', async () => {
    const parent = await add('the parent');
    const child = await add('the child');
    await add('not a child');
    await ctx.mcp.modifyTask({ uuid: child, gtdparent: parent });

    const viaMcp = await ctx.mcp.listTasks({ gtdparent: parent });
    const viaRest = await ctx.api.listTasks({ gtdparent: parent });

    assert.deepEqual(viaMcp.map((t) => t.uuid), [child]);
    assert.deepEqual(viaRest.body.map((t) => t.id), [child]);
  });

  it('a gtdparent that is not uuid-shaped matches nothing rather than acting as a filter', async () => {
    await add('anything', { project: 'x' });

    const rows = await ctx.mcp.listTasks({ gtdparent: 'project:x' });

    assert.deepEqual(rows, []);
  });
});
