// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import {
  addTaskCompletedOn,
  addTaskDeletedOn,
  addTasksCompletedAroundADay,
  addTicketTasks,
  startTasksInTwoBuckets,
} from './flows/review-filters.flow.mjs';

const listSortedIds = (rows) => rows.map((r) => r.uuid ?? r.id).sort();

describe('list_tasks filters for a daily review', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  describe('active', () => {
    it('MCP lists only the started tasks, whatever their bucket', async () => {
      const started = await startTasksInTwoBuckets(ctx);

      const rows = await ctx.mcp.listTasks({ active: true });

      assert.deepEqual(listSortedIds(rows), [...started].sort());
    });

    it('REST answers the same started tasks', async () => {
      const started = await startTasksInTwoBuckets(ctx);

      const res = await ctx.api.listTasks({ active: 'true' });

      assert.equal(res.status, 200);
      assert.deepEqual(listSortedIds(res.body), [...started].sort());
    });
  });

  describe('completedAfter / completedBefore', () => {
    it('MCP lists the tasks completed inside the window', async () => {
      const inside = await addTasksCompletedAroundADay(ctx);

      const rows = await ctx.mcp.listTasks({ status: 'completed', completedAfter: '2026-10-12', completedBefore: '2026-10-13' });

      assert.deepEqual(listSortedIds(rows), [inside]);
    });

    it('a deleted task is not in the window, though Taskwarrior stamps its end too', async () => {
      const inside = await addTasksCompletedAroundADay(ctx);
      await addTaskDeletedOn(ctx, 'dropped on the day', '2026-10-12T10:00:00');

      const rows = await ctx.mcp.listTasks({ status: 'completed', completedAfter: '2026-10-12', completedBefore: '2026-10-13' });

      assert.deepEqual(listSortedIds(rows), [inside]);
    });

    it('one bound alone leaves the window open on the other side', async () => {
      await addTaskCompletedOn(ctx, 'old', '2026-01-01T12:00:00');
      const recent = await addTaskCompletedOn(ctx, 'recent', '2026-10-12T12:00:00');

      const rows = await ctx.mcp.listTasks({ status: 'completed', completedAfter: '2026-10-01' });

      assert.deepEqual(listSortedIds(rows), [recent]);
    });

    it('MCP refuses a window on any status but completed', async () => {
      const result = await ctx.mcp.listTasksExpectingError({ status: 'all', completedAfter: '2026-10-12' });

      assert.equal(result.isError, true);
      assert.match(result.text, /completed/);
    });

    it('MCP refuses a bound that is not an ISO date or date-time', async () => {
      const result = await ctx.mcp.listTasksExpectingError({ status: 'completed', completedAfter: 'project:x' });

      assert.equal(result.isError, true);
    });

    it('REST lists done tasks in the same window', async () => {
      const inside = await addTasksCompletedAroundADay(ctx);

      const res = await ctx.api.listTasks({ status: 'done', completed_after: '2026-10-12', completed_before: '2026-10-13' });

      assert.equal(res.status, 200);
      assert.deepEqual(listSortedIds(res.body), [inside]);
      assert.equal(res.body[0].status, 'done');
    });

    it('REST refuses a window without status=done', async () => {
      const res = await ctx.api.listTasks({ completed_after: '2026-10-12' });

      assert.equal(res.status, 400);
    });

    it('REST refuses a bound that is not an ISO date or date-time', async () => {
      const res = await ctx.api.listTasks({ status: 'done', completed_after: 'project:x' });

      assert.equal(res.status, 400);
    });
  });

  describe('search over several terms', () => {
    it('MCP keeps a task matching any of the terms, in its description or an annotation', async () => {
      const matching = await addTicketTasks(ctx);

      const rows = await ctx.mcp.listTasks({ search: ['sa-3480', '!1312'] });

      assert.deepEqual(listSortedIds(rows), [...matching].sort());
    });

    it('MCP still takes a single term as a string', async () => {
      const [first] = await addTicketTasks(ctx);

      const rows = await ctx.mcp.listTasks({ search: 'SA-3480' });

      assert.deepEqual(listSortedIds(rows), [first]);
    });

    it('MCP refuses an empty list of terms', async () => {
      const result = await ctx.mcp.listTasksExpectingError({ search: [] });

      assert.equal(result.isError, true);
    });

    it('REST takes the terms as a repeated search parameter', async () => {
      const first = await ctx.mcp.addTask({ description: 'SA-3480 grant a role', tags: ['next'] });
      const second = await ctx.mcp.addTask({ description: 'SA-3478 dropdown', tags: ['next'] });
      await ctx.mcp.addTask({ description: 'SA-9999 unrelated', tags: ['next'] });

      const res = await ctx.api.listTasks(new URLSearchParams([['search', 'sa-3480'], ['search', 'sa-3478']]));

      assert.equal(res.status, 200);
      assert.deepEqual(listSortedIds(res.body), [first.uuid, second.uuid].sort());
    });
  });
});
