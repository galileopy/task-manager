// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The decorated view models behind the Today / Ready / Project-detail pages:
// GET /api/v1/today, GET /api/v1/ready and GET /api/v1/project/:id return rows
// in the same decorated shape as /api/v1/dashboard (pills/metaBits/searchText/
// uuid — what Catalog.taskDecoder reads), selected by the same rules as the
// record endpoints under /api/v1/tasks/*. Ready and project rows additionally
// carry the raw task `record`, which feeds the pages' edit modals.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { assertDecoratedRow } from './decorated-row-assertion.mjs';

describe('page view models', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  describe('GET /api/v1/today', () => {
    it('returns decorated ready and overdue rows plus the inbox count', async () => {
      await ctx.mcp.capture('unclarified thing');
      const ready = await ctx.mcp.addTask({ description: 'ready item', tags: ['next'] });
      const overdue = await ctx.mcp.addTask({
        description: 'overdue item',
        tags: ['next'],
        due: '2020-01-01',
      });

      const today = (await ctx.api.today()).body;
      assert.equal(today.inboxCount, 1);
      assert.equal(today.ready.some((t) => t.uuid === ready.uuid), true);
      assert.equal(today.overdue.some((t) => t.uuid === overdue.uuid), true);
      assertDecoratedRow(today.ready.find((t) => t.uuid === ready.uuid));
      assertDecoratedRow(today.overdue.find((t) => t.uuid === overdue.uuid));
    });

    it('keeps a sleeping tickler out of ready, overdue and the inbox count', async () => {
      const { uuid } = await ctx.mcp.addTask({
        description: 'asleep tickler',
        tags: ['tick'],
        due: '2099-01-01',
      });

      const today = (await ctx.api.today()).body;
      assert.equal(today.inboxCount, 0);
      assert.equal(today.ready.some((t) => t.uuid === uuid), false);
      assert.equal(today.overdue.some((t) => t.uuid === uuid), false);
    });

    it('scopes ready to the default context from settings', async () => {
      await ctx.api.createContext('office');
      await ctx.api.patchSettings({ defaultContext: 'office' });
      const inCtx = await ctx.mcp.addTask({ description: 'office task', tags: ['next'] });
      await ctx.api.patchTask(inCtx.uuid, { context: 'office' });
      const outCtx = await ctx.mcp.addTask({ description: 'elsewhere task', tags: ['next'] });

      const today = (await ctx.api.today()).body;
      assert.equal(today.ready.some((t) => t.uuid === inCtx.uuid), true);
      assert.equal(today.ready.some((t) => t.uuid === outCtx.uuid), false);
    });
  });

  describe('GET /api/v1/ready', () => {
    it('returns decorated next-bucket rows, each carrying its raw record', async () => {
      const { uuid } = await ctx.mcp.addTask({ description: 'actionable', tags: ['next'] });
      await ctx.mcp.addTask({ description: 'parked', tags: ['someday'] });

      const ready = (await ctx.api.ready()).body;
      assert.equal(ready.tasks.length, 1);
      const row = ready.tasks[0];
      assert.equal(row.uuid, uuid);
      assertDecoratedRow(row);
      // The raw record feeds the edit modal — fields the decorated row lacks.
      assert.equal(row.record.id, uuid);
      assert.equal(row.record.title, 'actionable');
      assert.equal(row.record.status, 'next');
    });

    it('applies the context and capacity filters like /api/v1/tasks/ready', async () => {
      await ctx.api.createContext('office');
      const small = await ctx.mcp.addTask({ description: 'small office task', tags: ['next'] });
      await ctx.api.patchTask(small.uuid, { context: 'office', timeEstimateMinutes: 10 });
      const big = await ctx.mcp.addTask({ description: 'big office task', tags: ['next'] });
      await ctx.api.patchTask(big.uuid, { context: 'office', timeEstimateMinutes: 120 });
      await ctx.mcp.addTask({ description: 'no context task', tags: ['next'] });

      const filtered = (await ctx.api.ready({ context: 'office', max_minutes: 30 })).body;
      assert.deepEqual(filtered.tasks.map((t) => t.uuid), [small.uuid]);
    });
  });

  describe('GET /api/v1/project/:id', () => {
    it('returns the project metadata with decorated task rows carrying records', async () => {
      const { uuid } = await ctx.mcp.addTask({
        description: 'project task',
        tags: ['next'],
        project: 'home',
      });
      await ctx.mcp.addTask({ description: 'other project task', tags: ['next'], project: 'work' });

      const proj = (await ctx.api.projectView('home')).body;
      assert.equal(proj.id, 'home');
      assert.equal(proj.name, 'home');
      assert.equal('outcome' in proj, true);
      assert.equal('status' in proj, true);
      assert.equal('reviewCadenceDays' in proj, true);
      assert.deepEqual(proj.tasks.map((t) => t.uuid), [uuid]);
      assertDecoratedRow(proj.tasks[0]);
      assert.equal(proj.tasks[0].record.id, uuid);
      assert.equal(proj.tasks[0].record.projectId, 'home');
    });
  });
});
