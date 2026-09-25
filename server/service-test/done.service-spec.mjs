// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// GET /api/v1/done — the Done page's read model: completed tasks only, in the
// dashboard row shape (so that table + its filters are reusable), most-recently
// closed first, windowed by close date.
//
// Parity: the same capability over MCP is list_tasks with status "completed";
// each test that asserts the REST window also asserts the MCP side sees the
// same completed set, so neither transport can drift into being the only way to
// read closed work.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { assertDecoratedRow } from './decorated-row-assertion.mjs';

describe('done read model', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('returns completed tasks and no pending one', async () => {
    const closed = await ctx.mcp.addTask({ description: 'closed work', tags: ['next'] });
    const open = await ctx.mcp.addTask({ description: 'open work', tags: ['next'] });
    await ctx.mcp.completeTask(closed.uuid);

    const { status, body } = await ctx.api.doneList();
    assert.equal(status, 200);
    assert.deepEqual(body.tasks.map((t) => t.uuid), [closed.uuid]);
    assert.equal(body.tasks.some((t) => t.uuid === open.uuid), false);

    const viaMcp = await ctx.mcp.listTasks({ status: 'completed' });
    assert.deepEqual(viaMcp.map((t) => t.uuid), [closed.uuid]);
  });

  it('carries the dashboard row shape the catalog table renders', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'shaped row', project: 'alpha', tags: ['next', 'api'] });
    await ctx.mcp.completeTask(uuid);

    const [row] = (await ctx.api.doneList()).body.tasks;
    assert.equal(row.desc, 'shaped row');
    assert.equal(row.project, 'alpha');
    assert.equal(row.tags.includes('api'), true);
    assert.equal(row.searchText.includes('shaped row'), true);
    assert.equal(typeof row.shortUuid, 'string');
    assert.equal(typeof row.doneISO, 'string');
    assertDecoratedRow(row);
  });

  it('labels the row with when it was closed, not with its due date', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'was overdue', tags: ['next'], due: '2020-01-01' });
    await ctx.mcp.completeTask(uuid);

    const [row] = (await ctx.api.doneList()).body.tasks;
    assert.deepEqual(row.metaBits, ['done today']);
    assert.equal(row.cardClass.includes('overdue'), false);
    assert.equal(row.pills.some((p) => p.text === 'overdue'), false);
  });

  // A "next" badge on closed work names a bucket the task has already left.
  it('drops the GTD state pill from a closed row', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'was next', tags: ['next'] });
    await ctx.mcp.completeTask(uuid);

    const [row] = (await ctx.api.doneList()).body.tasks;
    assert.equal(row.pills.some((p) => p.text === 'next'), false);
    assert.equal(row.tags.includes('next'), true);
  });

  // Backdated rather than closed back-to-back: Taskwarrior stores `end` to the
  // second, so two completions in the same second tie and the assertion would
  // ride on the tiebreak instead of on the ordering being tested.
  it('orders most recently closed first', async () => {
    const older = await ctx.mcp.addTask({ description: 'closed earlier', tags: ['next'] });
    await ctx.mcp.completeTask(older.uuid);
    await ctx.seed([older.uuid, 'modify', 'end:now-2days']);
    const newer = await ctx.mcp.addTask({ description: 'closed later', tags: ['next'] });
    await ctx.mcp.completeTask(newer.uuid);

    const rows = (await ctx.api.doneList()).body.tasks;
    assert.deepEqual(rows.map((t) => t.desc), ['closed later', 'closed earlier']);
  });

  it('keeps a task closed before the window out, and days=0 brings it back', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'ancient history', tags: ['next'] });
    await ctx.mcp.completeTask(uuid);
    // The store has no API for backdating a close, so drive the CLI directly.
    await ctx.seed([uuid, 'modify', 'end:2020-01-01T12:00:00']);

    const windowed = (await ctx.api.doneList({ days: 30 })).body;
    assert.equal(windowed.tasks.some((t) => t.uuid === uuid), false);
    assert.equal(windowed.days, 30);

    const allTime = (await ctx.api.doneList({ days: 0 })).body;
    assert.equal(allTime.tasks.some((t) => t.uuid === uuid), true);
    assert.equal(allTime.total, 1);
    assert.equal(allTime.truncated, false);
  });
});
