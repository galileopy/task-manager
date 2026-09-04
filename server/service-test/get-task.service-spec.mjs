// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Fetch a single task by uuid — the lookup path list_tasks can't serve (it
// filters by status/project/tag/search only). One TaskService.get behind both
// transports: the get_task MCP tool and GET /api/v1/tasks/:id.
//
// A uuid resolves full or by a leading prefix (Taskwarrior matches the start of
// the uuid); anything not uuid-shaped matches nothing rather than being lexed
// as a Taskwarrior filter.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('get task by uuid', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('get_task returns the task for its full uuid (MCP)', async () => {
    const created = await ctx.mcp.addTask({ description: 'find me', tags: ['next'] });

    const hits = await ctx.mcp.getTask({ uuid: created.uuid });
    assert.equal(hits.length, 1);
    assert.equal(hits[0].uuid, created.uuid);
    assert.equal(hits[0].description, 'find me');
  });

  it('get_task resolves a leading uuid prefix (MCP)', async () => {
    const created = await ctx.mcp.addTask({ description: 'prefix me', tags: ['next'] });

    const hits = await ctx.mcp.getTask({ uuid: created.uuid.slice(0, 8) });
    assert.equal(hits.length, 1);
    assert.equal(hits[0].uuid, created.uuid);
  });

  it('get_task returns an empty array for an unknown uuid (MCP)', async () => {
    const hits = await ctx.mcp.getTask({ uuid: 'deadbeef-0000-0000-0000-000000000000' });
    assert.deepEqual(hits, []);
  });

  it('get_task matches nothing for input that is not uuid-shaped (MCP)', async () => {
    await ctx.mcp.addTask({ description: 'demo project task', project: 'demo', tags: ['next'] });

    // Would be lexed as an attribute filter if passed to the CLI unguarded.
    const hits = await ctx.mcp.getTask({ uuid: 'project:demo' });
    assert.deepEqual(hits, []);
  });

  it('get_task projects to the chosen fields (uuid always kept) (MCP)', async () => {
    const created = await ctx.mcp.addTask({ description: 'compact', project: 'demo', tags: ['next'] });

    const [row] = await ctx.mcp.getTask({ uuid: created.uuid, fields: ['description', 'project'] });
    assert.deepEqual([...Object.keys(row)].sort(), ['description', 'project', 'uuid']);
  });

  it('REST GET /api/v1/tasks/:id returns the record by uuid', async () => {
    const created = await ctx.mcp.addTask({ description: 'rest find', tags: ['next'] });

    const res = await ctx.api.getTask(created.uuid);
    assert.equal(res.status, 200);
    assert.equal(res.body.id, created.uuid);
    assert.equal(res.body.title, 'rest find');
  });

  it('REST GET /api/v1/tasks/:id resolves a leading prefix', async () => {
    const created = await ctx.mcp.addTask({ description: 'rest prefix', tags: ['next'] });

    const res = await ctx.api.getTask(created.uuid.slice(0, 8));
    assert.equal(res.status, 200);
    assert.equal(res.body.id, created.uuid);
  });

  it('REST GET /api/v1/tasks/:id is 404 for an unknown uuid', async () => {
    const res = await ctx.api.getTask('deadbeef-0000-0000-0000-000000000000');
    assert.equal(res.status, 404);
  });
});
