// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The GTD "drop" — Taskwarrior has no cancel status, so dropping a task deletes
// it (recoverable until purge). Both transports must agree: REST
// POST /tasks/:id/drop and the MCP delete_task tool. The e2e reset helper leans
// on the REST route for every spec run, but nothing pinned its contract until
// now, and nothing pinned the two transports against each other.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('drop / delete a task', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('REST drop deletes the task and takes it off the lists', async () => {
    const t = await ctx.mcp.addTask({ description: 'rest drop me', tags: ['next'] });

    const res = await ctx.api.drop(t.uuid);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'dropped', 'serialized as dropped');

    const dash = (await ctx.api.dashboard()).body;
    assert.equal(dash.states.next.some((r) => r.uuid === t.uuid), false, 'gone from next');
  });

  it('MCP delete_task deletes the task and takes it off the lists', async () => {
    const t = await ctx.mcp.addTask({ description: 'mcp drop me', tags: ['next'] });

    const gone = await ctx.mcp.deleteTask(t.uuid);
    assert.equal(gone.status, 'deleted', 'raw TW status');

    const dash = (await ctx.api.dashboard()).body;
    assert.equal(dash.states.next.some((r) => r.uuid === t.uuid), false, 'gone from next');
  });

  // Parity: same operation, same resulting store state, whichever transport ran
  // it. The two report it under different vocabularies (the REST serializer says
  // `dropped`, the raw TW row says `deleted`) — that mapping is the contract.
  it('both transports leave the task in the same state', async () => {
    const viaRest = await ctx.mcp.addTask({ description: 'parity rest', tags: ['next'] });
    const viaMcp = await ctx.mcp.addTask({ description: 'parity mcp', tags: ['next'] });

    await ctx.api.drop(viaRest.uuid);
    await ctx.mcp.deleteTask(viaMcp.uuid);

    const all = await ctx.mcp.listTasks({ status: 'all' });
    const rows = Array.isArray(all) ? all : (all.tasks ?? []);
    const statusOf = (uuid) => rows.find((r) => r.uuid === uuid)?.status;
    assert.equal(statusOf(viaRest.uuid), 'deleted');
    assert.equal(statusOf(viaMcp.uuid), 'deleted');
  });

  // Asserts only that it fails. The route has a 404 guard, but `tasks.delete`
  // throws on an unresolvable uuid before the guard is reached, so this is
  // currently a 500 — tracked separately. Pinning "not 2xx" keeps the property
  // that matters (a bad uuid is never reported as a successful drop) without
  // freezing the wrong status code into the suite.
  it('dropping an unknown uuid fails rather than silently succeeding', async () => {
    const res = await ctx.api.drop('00000000-0000-0000-0000-000000000000');
    assert.ok(res.status >= 400, `expected a failure, got ${res.status}`);
  });
});
