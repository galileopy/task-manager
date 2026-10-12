// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The flow stages are the user's, not the app's: the app only tracks a task
// through them. The ordered list is the store's own `uda.flowstage.values`, and
// each stage's bucket is a `flowstage.<stage>.waitingon` setting beside it — a
// stage that names a blocker files in waiting on it, one that names none files
// in next, and the last stage completes the task. This suite configures a store
// the way a user would (overrides after the contract block) and pins that both
// transports follow it, and that the contract does not call the override a
// mismatch.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { captureInboxTask, captureStagedTask } from './flows/flow-task.flow.mjs';

const USER_STAGES = ['todo', 'doing', 'peer-review', 'done'];
const USER_CONFIG = [
  `uda.flowstage.values=${USER_STAGES.join(',')}`,
  'flowstage.peer-review.waitingon=team',
];
const CONFIGURED_LIST = /todo, doing, peer-review, done/;

describe('user-defined flow stages', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext({ taskrcExtra: USER_CONFIG });
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  describe('the stage list is the store\'s', () => {
    const FILING = {
      todo: { bucket: 'next' },
      doing: { bucket: 'next' },
      'peer-review': { bucket: 'waiting', waitingon: 'team' },
      done: { completes: true },
    };

    it('MCP list_flow_stages returns the configured stages and how each files', async () => {
      const result = await ctx.mcp.listFlowStages();

      assert.deepEqual(result, { stages: USER_STAGES, filing: FILING });
    });

    it('REST GET /api/v1/flow/stages returns the same', async () => {
      const res = await ctx.api.flowStages();

      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { stages: USER_STAGES, filing: FILING });
    });

    it('the dashboard rows carry the configured list', async () => {
      await ctx.mcp.addTask({ description: 'any task', tags: ['next'] });

      const dash = (await ctx.api.dashboard()).body;

      assert.deepEqual(dash.flowStages, USER_STAGES);
      assert.deepEqual(dash.states.next[0].flowStages, USER_STAGES);
    });

    it('MCP list_flow_tasks groups by the configured stages', async () => {
      const result = await ctx.mcp.listFlowTasks();

      assert.deepEqual(result.stages.map((s) => s.stage), USER_STAGES);
    });

    it('REST GET /api/v1/flow/tasks groups by the configured stages', async () => {
      const res = await ctx.api.flowTasks();

      assert.deepEqual(res.body.stages.map((s) => s.stage), USER_STAGES);
    });
  });

  describe('each configured stage files its bucket', () => {
    it('MCP: a stage with a blocker waits on it', async () => {
      const uuid = await captureInboxTask(ctx.mcp, 'mcp peer review');

      const task = await ctx.mcp.setFlowstage({ uuid, stage: 'peer-review' });

      assert.ok(task.tags.includes('waiting'));
      assert.equal(task.waitingon, 'team');
    });

    it('MCP: a stage without a blocker is next', async () => {
      const uuid = await captureInboxTask(ctx.mcp, 'mcp doing');

      const task = await ctx.mcp.setFlowstage({ uuid, stage: 'doing' });

      assert.ok(task.tags.includes('next'));
      assert.equal(task.waitingon, undefined);
    });

    it('REST: a stage with a blocker waits on it', async () => {
      const uuid = await captureInboxTask(ctx.mcp, 'rest peer review');

      const res = await ctx.api.setFlowStage(uuid, 'peer-review');

      assert.equal(res.body.status, 'waiting');
      assert.equal(res.body.waitingOn, 'team');
    });

    it('REST: a stage without a blocker is next', async () => {
      const uuid = await captureInboxTask(ctx.mcp, 'rest doing');

      const res = await ctx.api.setFlowStage(uuid, 'doing');

      assert.equal(res.body.status, 'next');
      assert.equal(res.body.waitingOn, null);
    });

    it('MCP: the last stage completes the task', async () => {
      const uuid = await captureInboxTask(ctx.mcp, 'mcp finish');

      await ctx.mcp.setFlowstage({ uuid, stage: 'done' });

      const [stored] = await ctx.mcp.getTask({ uuid });
      assert.equal(stored.status, 'completed');
      assert.equal(stored.flowstage, 'done');
    });

    it('REST: the last stage completes the task', async () => {
      const uuid = await captureInboxTask(ctx.mcp, 'rest finish');

      await ctx.api.setFlowStage(uuid, 'done');

      const stored = (await ctx.api.getTask(uuid)).body;
      assert.equal(stored.status, 'done');
      assert.equal(stored.flowStage, 'done');
    });

    it('MCP complete_task on a flow task closes it at the last stage', async () => {
      const uuid = await captureStagedTask(ctx.mcp, 'mcp complete', 'doing');

      await ctx.mcp.completeTask(uuid);

      const [stored] = await ctx.mcp.getTask({ uuid });
      assert.equal(stored.flowstage, 'done');
    });

    it('REST POST /complete on a flow task closes it at the last stage', async () => {
      const uuid = await captureStagedTask(ctx.mcp, 'rest complete', 'doing');

      await ctx.api.done(uuid);

      const stored = (await ctx.api.getTask(uuid)).body;
      assert.equal(stored.flowStage, 'done');
    });

    it('MCP block_flow_task on the stage\'s own blocker is refused', async () => {
      const uuid = await captureStagedTask(ctx.mcp, 'mcp own blocker', 'peer-review');

      const result = await ctx.mcp.blockFlowTaskExpectingError({ uuid, on: 'team' });

      assert.equal(result.isError, true);
    });

    it('REST POST /flowstage/block on the stage\'s own blocker answers 400', async () => {
      const uuid = await captureStagedTask(ctx.mcp, 'rest own blocker', 'peer-review');

      const res = await ctx.api.blockFlowTask(uuid, { on: 'team' });

      assert.equal(res.status, 400);
    });
  });

  describe('refusals', () => {
    it('MCP refuses a stage outside the configured list, naming the list', async () => {
      const uuid = await captureInboxTask(ctx.mcp, 'mcp default stage name');

      const result = await ctx.mcp.setFlowstageExpectingError({ uuid, stage: 'queued' });

      assert.equal(result.isError, true);
      assert.match(result.text, CONFIGURED_LIST);
    });

    it('REST answers 400 for a stage outside the configured list, naming the list', async () => {
      const uuid = await captureInboxTask(ctx.mcp, 'rest default stage name');

      const res = await ctx.api.setFlowStage(uuid, 'queued');

      assert.equal(res.status, 400);
      assert.match(res.body.detail, CONFIGURED_LIST);
    });
  });

  describe('the contract', () => {
    it('MCP store_contract reads a store with its own stage list as satisfied', async () => {
      const result = await ctx.mcp.storeContract();

      assert.equal(result.satisfied, true);
      assert.deepEqual(result.mismatched, []);
    });

    it('REST GET /api/v1/contract reads a store with its own stage list as satisfied', async () => {
      const res = await ctx.api.contract();

      assert.equal(res.body.satisfied, true);
      assert.deepEqual(res.body.mismatched, []);
    });
  });
});
