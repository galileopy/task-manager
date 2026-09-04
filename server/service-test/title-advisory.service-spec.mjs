// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The description is the task's TITLE; context belongs in annotations. Every
// tool/route that creates or rewrites a description says so in its contract and,
// as a soft check, still writes a long one but answers with a `warnings` entry
// naming the 90-character limit — on both transports.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

const SHORT = 'Fix the tickler bucket tag';
const LONG = 'x'.repeat(91);
const DATE = '2099-01-01';

const assertWarned = (payload) => {
  assert.ok(Array.isArray(payload.warnings), 'expected a warnings array');
  assert.equal(payload.warnings.length, 1);
  assert.match(payload.warnings[0], /90/);
  assert.match(payload.warnings[0], /annotat/i);
};

describe('description is the title (soft 90-char check)', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  describe('tool contract', () => {
    it('every create/rewrite tool states the title rule in its description', async () => {
      const tools = await ctx.mcp.listToolSchemas();
      for (const name of ['add_task', 'capture_task', 'add_tickler', 'modify_task']) {
        const tool = tools.find((t) => t.name === name);
        assert.ok(tool, `${name} is advertised`);
        assert.match(tool.description, /title/i, `${name} names the description as the title`);
        assert.match(tool.description, /annotat/i, `${name} points context at annotations`);
        assert.match(tool.description, /90/, `${name} states the soft limit`);
      }
    });

    it('every create tool states the one-task-one-unit rule with the [n/m] grouping idiom', async () => {
      const tools = await ctx.mcp.listToolSchemas();
      for (const name of ['add_task', 'capture_task', 'add_tickler']) {
        const { description } = tools.find((t) => t.name === name);
        assert.match(description, /independent unit of work/i, `${name} names the unit rule`);
        assert.match(description, /grouping tag/i, `${name} asks for a shared tag`);
        assert.match(description, /\[n\/m\]/, `${name} shows the step prefix`);
      }
    });
  });

  describe('MCP', () => {
    it('add_task: a short description carries no warnings', async () => {
      const created = await ctx.mcp.addTask({ description: SHORT });
      assert.equal(created.description, SHORT);
      assert.equal(created.warnings, undefined);
    });

    it('add_task: a long description is still written, with a warning', async () => {
      const created = await ctx.mcp.addTask({ description: LONG });
      assert.equal(created.description, LONG);
      assertWarned(created);
      const [listed] = await ctx.mcp.listTasks({ status: 'pending' });
      assert.equal(listed.description, LONG);
    });

    it('capture_task warns on a long description', async () => {
      const created = await ctx.mcp.capture(LONG);
      assert.equal(created.description, LONG);
      assertWarned(created);
    });

    it('add_tickler warns on a long description', async () => {
      const created = await ctx.mcp.addTickler(LONG, DATE);
      assert.equal(created.description, LONG);
      assertWarned(created);
    });

    it('modify_task warns when the new description is long, not otherwise', async () => {
      const { uuid } = await ctx.mcp.addTask({ description: SHORT });
      const untouched = await ctx.mcp.modifyTask({ uuid, addTags: ['next'] });
      assert.equal(untouched.warnings, undefined);
      const renamed = await ctx.mcp.modifyTask({ uuid, description: LONG });
      assert.equal(renamed.description, LONG);
      assertWarned(renamed);
    });
  });

  describe('REST', () => {
    it('POST /tasks/capture: short is clean, long warns', async () => {
      const clean = await ctx.api.capture(SHORT);
      assert.equal(clean.status, 201);
      assert.equal(clean.body.warnings, undefined);
      const warned = await ctx.api.capture(LONG);
      assert.equal(warned.status, 201);
      assert.equal(warned.body.title, LONG);
      assertWarned(warned.body);
    });

    it('POST /tasks warns on a long title', async () => {
      const res = await ctx.api.createTask(LONG);
      assert.equal(res.status, 201);
      assertWarned(res.body);
    });

    it('POST /tasks/tickler warns on a long description', async () => {
      const res = await ctx.api.addTickler(LONG, DATE);
      assert.equal(res.status, 201);
      assertWarned(res.body);
    });

    it('PATCH /tasks/:id warns when the new title is long, not otherwise', async () => {
      const { body: created } = await ctx.api.capture(SHORT);
      const untouched = await ctx.api.patchTask(created.id, { status: 'next' });
      assert.equal(untouched.body.warnings, undefined);
      const renamed = await ctx.api.patchTask(created.id, { title: LONG });
      assert.equal(renamed.status, 200);
      assert.equal(renamed.body.title, LONG);
      assertWarned(renamed.body);
    });
  });
});
