// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The flow subdomain's own verbs: reading the staged tasks grouped by stage,
// and marking a flow task blocked / unblocked.
//
// Blocked is a marker over a stage, not a stage: the task waits on someone its
// stage does not expect (dispatched → agent, in-review → reviewers; queued,
// refined and self-review expect nobody). Blocking keeps the stage and files the
// task in waiting on that someone; unblocking re-applies the stage, so the
// bucket and the default blocker come back exactly as set_flowstage would leave
// them.
//
// Both transports, thin over TaskService.flowTasks / blockFlowTask /
// unblockFlowTask: list_flow_tasks ↔ GET /api/v1/flow/tasks, block_flow_task ↔
// POST /api/v1/tasks/:id/flowstage/block, unblock_flow_task ↔
// POST /api/v1/tasks/:id/flowstage/unblock.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { FLOW_STAGE_ORDER } from './decorated-row-assertion.mjs';
import { createTestContext } from './test-context.mjs';

const ABSENT = '00000000-0000-4000-8000-000000000000';

describe('flow tools', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const nextTask = async (description, extra = {}) =>
    (await ctx.mcp.addTask({ description, tags: ['next'], ...extra })).uuid;

  const staged = async (description, stage, extra) => {
    const uuid = await nextTask(description, extra);
    await ctx.mcp.setFlowstage({ uuid, stage });
    return uuid;
  };

  const getTask = async (uuid) => (await ctx.mcp.getTask({ uuid }))[0];

  // Every stage's uuids and blocked flags, so the two transports' groupings
  // compare as plain data.
  const grouping = ({ stages }) =>
    stages.map(({ stage, tasks }) => ({
      stage,
      tasks: tasks.map((t) => ({ uuid: t.uuid ?? t.id, blocked: t.blocked })),
    }));

  const blockedFlagOf = async (uuid) => {
    const { stages } = await ctx.mcp.listFlowTasks();
    return stages.flatMap((s) => s.tasks).find((t) => t.uuid === uuid)?.blocked;
  };

  describe('list_flow_tasks / GET /api/v1/flow/tasks', () => {
    it('both transports group the same tasks under every stage, in flow order', async () => {
      const refined = await staged('refined one', 'refined');
      const dispatched = await staged('dispatched one', 'dispatched');
      await ctx.mcp.blockFlowTask({ uuid: dispatched, on: 'galileo' });
      await nextTask('not on the flow');

      const viaMcp = await ctx.mcp.listFlowTasks();
      const viaRest = await ctx.api.flowTasks();

      assert.equal(viaRest.status, 200);
      assert.deepEqual(viaMcp.stages.map((s) => s.stage), FLOW_STAGE_ORDER);
      assert.deepEqual(grouping(viaRest.body), grouping(viaMcp));
      const byStage = Object.fromEntries(grouping(viaMcp).map((s) => [s.stage, s.tasks]));
      assert.deepEqual(byStage.refined, [{ uuid: refined, blocked: false }]);
      assert.deepEqual(byStage.dispatched, [{ uuid: dispatched, blocked: true }]);
    });

    it('REST answers task records, carrying the stage and the blocker', async () => {
      const uuid = await staged('record shape', 'in-review');

      const res = await ctx.api.flowTasks({ stage: 'in-review' });

      const [row] = res.body.stages[0].tasks;
      assert.equal(row.id, uuid);
      assert.equal(row.flowStage, 'in-review');
      assert.equal(row.waitingOn, 'reviewers');
      assert.equal(row.blocked, false);
    });

    it('stage narrows to that one stage on both transports', async () => {
      await staged('refined', 'refined');
      const dispatched = await staged('dispatched', 'dispatched');

      const viaMcp = await ctx.mcp.listFlowTasks({ stage: 'dispatched' });
      const viaRest = await ctx.api.flowTasks({ stage: 'dispatched' });

      assert.deepEqual(grouping(viaMcp), [{ stage: 'dispatched', tasks: [{ uuid: dispatched, blocked: false }] }]);
      assert.deepEqual(grouping(viaRest.body), grouping(viaMcp));
    });

    it('gtdparent and project narrow on both transports', async () => {
      const card = (await ctx.mcp.addTask({ description: 'card', tags: ['reference'] })).uuid;
      const child = await staged('child', 'refined', { project: 'flowa' });
      await ctx.mcp.modifyTask({ uuid: child, gtdparent: card });
      await staged('other project', 'refined', { project: 'flowb' });

      const uuids = (body) => body.stages.flatMap((s) => s.tasks).map((t) => t.uuid ?? t.id);
      const mcpParent = await ctx.mcp.listFlowTasks({ gtdparent: card.slice(0, 8) });
      const restParent = await ctx.api.flowTasks({ gtdparent: card.slice(0, 8) });
      const mcpProject = await ctx.mcp.listFlowTasks({ project: 'flowa' });
      const restProject = await ctx.api.flowTasks({ project: 'flowa' });

      assert.deepEqual(uuids(mcpParent), [child]);
      assert.deepEqual(uuids(restParent.body), [child]);
      assert.deepEqual(uuids(mcpProject), [child]);
      assert.deepEqual(uuids(restProject.body), [child]);
    });

    it('MCP fields projects each task, keeping uuid and blocked', async () => {
      const uuid = await staged('projected', 'refined');

      const { stages } = await ctx.mcp.listFlowTasks({ stage: 'refined', fields: ['description'] });

      assert.deepEqual(stages[0].tasks, [{ uuid, description: 'projected', blocked: false }]);
    });

    it('an unknown stage is refused on both transports', async () => {
      const mcp = await ctx.mcp.listFlowTasksExpectingError({ stage: 'shipped' });
      const res = await ctx.api.flowTasks({ stage: 'shipped' });

      assert.equal(mcp.isError, true);
      assert.equal(res.status, 400);
      assert.match(res.body.detail, /flow stage/);
    });
  });

  describe('block_flow_task / POST /flowstage/block', () => {
    it('MCP files a dispatched task in waiting on the blocker, keeping its stage', async () => {
      const uuid = await staged('mcp block', 'dispatched');

      const task = await ctx.mcp.blockFlowTask({ uuid, on: 'galileo' });

      assert.equal(task.flowstage, 'dispatched');
      assert.ok(task.tags.includes('waiting'));
      assert.equal(task.waitingon, 'galileo');
      assert.equal(await blockedFlagOf(uuid), true);
    });

    it('REST does the same and answers the record', async () => {
      const uuid = await staged('rest block', 'dispatched');

      const res = await ctx.api.blockFlowTask(uuid, { on: 'galileo' });

      assert.equal(res.status, 200);
      assert.equal(res.body.flowStage, 'dispatched');
      assert.equal(res.body.status, 'waiting');
      assert.equal(res.body.waitingOn, 'galileo');
      assert.equal(await blockedFlagOf(uuid), true);
    });

    it('blocks a stage filed in next, moving it to waiting', async () => {
      const uuid = await staged('refined block', 'refined');

      const res = await ctx.api.blockFlowTask(uuid, { on: 'design' });

      assert.equal(res.body.status, 'waiting');
      assert.equal(res.body.flowStage, 'refined');
      assert.equal(await blockedFlagOf(uuid), true);
    });

    it('note is annotated on both transports', async () => {
      const a = await staged('note mcp', 'dispatched');
      const b = await staged('note rest', 'dispatched');

      await ctx.mcp.blockFlowTask({ uuid: a, on: 'galileo', note: 'needs the API key' });
      await ctx.api.blockFlowTask(b, { on: 'galileo', note: 'needs a decision' });

      assert.deepEqual((await getTask(a)).annotations.map((n) => n.description), ['needs the API key']);
      assert.deepEqual((await getTask(b)).annotations.map((n) => n.description), ['needs a decision']);
    });

    it('a task with no flow stage is refused on both transports and left alone', async () => {
      const uuid = await nextTask('not a flow task');

      const mcp = await ctx.mcp.blockFlowTaskExpectingError({ uuid, on: 'galileo' });
      const rest = await ctx.api.blockFlowTask(uuid, { on: 'galileo' });

      assert.equal(mcp.isError, true);
      assert.match(mcp.text, /flow/);
      assert.equal(rest.status, 400);
      assert.deepEqual((await getTask(uuid)).tags, ['next']);
    });

    it('a merged task is refused on both transports', async () => {
      const uuid = await staged('merged', 'merged');

      const mcp = await ctx.mcp.blockFlowTaskExpectingError({ uuid, on: 'galileo' });
      const rest = await ctx.api.blockFlowTask(uuid, { on: 'galileo' });

      assert.equal(mcp.isError, true);
      assert.equal(rest.status, 400);
      assert.equal((await getTask(uuid)).status, 'completed');
    });

    it('a blocker equal to the stage default is refused on both transports', async () => {
      const uuid = await staged('default blocker', 'dispatched');

      const mcp = await ctx.mcp.blockFlowTaskExpectingError({ uuid, on: 'agent' });
      const rest = await ctx.api.blockFlowTask(uuid, { on: 'agent' });

      assert.equal(mcp.isError, true);
      assert.match(mcp.text, /agent/);
      assert.equal(rest.status, 400);
      assert.equal(await blockedFlagOf(uuid), false);
    });

    it('a missing or blank blocker is refused on both transports', async () => {
      const uuid = await staged('no blocker', 'refined');

      const mcp = await ctx.mcp.blockFlowTaskExpectingError({ uuid, on: '' });
      const missing = await ctx.api.blockFlowTask(uuid, {});
      const blank = await ctx.api.blockFlowTask(uuid, { on: '   ' });

      assert.equal(mcp.isError, true);
      assert.equal(missing.status, 400);
      assert.equal(blank.status, 400);
      assert.deepEqual((await getTask(uuid)).tags, ['next']);
    });

    it('a started task is refused on both transports, stage and bucket unchanged', async () => {
      const uuid = await staged('started', 'refined');
      await ctx.mcp.startTask(uuid);

      const mcp = await ctx.mcp.blockFlowTaskExpectingError({ uuid, on: 'galileo' });
      const rest = await ctx.api.blockFlowTask(uuid, { on: 'galileo' });

      const stored = await getTask(uuid);
      assert.equal(mcp.isError, true);
      assert.match(mcp.text, /stop the task/);
      assert.equal(rest.status, 400);
      assert.deepEqual(stored.tags, ['next']);
      assert.equal(stored.flowstage, 'refined');
    });

    it('an unknown task is a 404', async () => {
      const res = await ctx.api.blockFlowTask(ABSENT, { on: 'galileo' });

      assert.equal(res.status, 404);
    });
  });

  describe('unblock_flow_task / POST /flowstage/unblock', () => {
    it('MCP brings a blocked dispatched task back to waiting on the agent', async () => {
      const uuid = await staged('mcp unblock', 'dispatched');
      await ctx.mcp.blockFlowTask({ uuid, on: 'galileo' });

      const task = await ctx.mcp.unblockFlowTask({ uuid });

      assert.equal(task.flowstage, 'dispatched');
      assert.ok(task.tags.includes('waiting'));
      assert.equal(task.waitingon, 'agent');
      assert.equal(await blockedFlagOf(uuid), false);
    });

    it('REST brings a blocked refined task back to next, blocker cleared', async () => {
      const uuid = await staged('rest unblock', 'refined');
      await ctx.api.blockFlowTask(uuid, { on: 'design' });

      const res = await ctx.api.unblockFlowTask(uuid);

      assert.equal(res.status, 200);
      assert.equal(res.body.flowStage, 'refined');
      assert.equal(res.body.status, 'next');
      assert.equal(res.body.waitingOn, null);
    });

    it('a task with no flow stage is refused on both transports', async () => {
      const uuid = await nextTask('not a flow task');

      const mcp = await ctx.mcp.unblockFlowTaskExpectingError({ uuid });
      const rest = await ctx.api.unblockFlowTask(uuid);

      assert.equal(mcp.isError, true);
      assert.equal(rest.status, 400);
    });
  });
});
