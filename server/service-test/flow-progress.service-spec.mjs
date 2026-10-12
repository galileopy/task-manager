// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// A project's flow progress: how far its work has moved through the stages, the
// numbers behind the Flow board's header. The total is the project's work, not
// only its staged tickets: an open task with no flow stage is work that has not
// started, so it counts, and is listed apart as missing its stage so it can be
// staged. A reference card is not work, a deleted task is dropped work, and a
// completed task that never entered the flow was done outside it; none counts.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { FLOW_STAGE_ORDER } from './decorated-row-assertion.mjs';
import { addProjectTask, addStagedProjectTask, seedFlowProgressProject } from './flows/flow-task.flow.mjs';

const PROJECT = 'alpha';

describe('flow progress', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const indexUuidsByStage = (progress) =>
    Object.fromEntries(progress.stages
      .filter((s) => s.tasks.length)
      .map((s) => [s.stage, s.tasks.map((t) => t.uuid)]));

  describe('get_flow_progress / GET /api/v1/flow/progress', () => {
    it('MCP counts the project\'s work by stage in flow order, subprojects included', async () => {
      const seeded = await seedFlowProgressProject(ctx.mcp, PROJECT);

      const progress = await ctx.mcp.getFlowProgress({ project: PROJECT });

      assert.equal(progress.project, PROJECT);
      assert.deepEqual(progress.stages.map((s) => s.stage), FLOW_STAGE_ORDER);
      assert.deepEqual(indexUuidsByStage(progress), seeded.byStage);
      assert.equal(progress.total, 7);
    });

    it('MCP lists an open task with no stage as missing one, and counts it', async () => {
      const seeded = await seedFlowProgressProject(ctx.mcp, PROJECT);

      const progress = await ctx.mcp.getFlowProgress({ project: PROJECT });

      assert.deepEqual(progress.unstaged.map((t) => t.uuid).sort(), [...seeded.unstaged].sort());
    });

    it('each listed task carries its uuid and title', async () => {
      const uuid = await addStagedProjectTask(ctx.mcp, 'the title', 'dispatched', { project: PROJECT });

      const progress = await ctx.mcp.getFlowProgress({ project: PROJECT });

      assert.deepEqual(indexUuidsByStage(progress), { dispatched: [uuid] });
      assert.deepEqual(progress.stages.find((s) => s.stage === 'dispatched').tasks, [
        { uuid, description: 'the title' },
      ]);
    });

    it('REST answers the same progress as MCP', async () => {
      await seedFlowProgressProject(ctx.mcp, PROJECT);

      const viaMcp = await ctx.mcp.getFlowProgress({ project: PROJECT });
      const viaRest = await ctx.api.flowProgress({ project: PROJECT });

      assert.equal(viaRest.status, 200);
      assert.deepEqual(viaRest.body, viaMcp);
    });

    it('a project with no work answers a zero total and every stage empty', async () => {
      const progress = await ctx.mcp.getFlowProgress({ project: 'nothing-here' });

      assert.equal(progress.total, 0);
      assert.deepEqual(progress.stages.map((s) => s.tasks), FLOW_STAGE_ORDER.map(() => []));
      assert.deepEqual(progress.unstaged, []);
    });

    it('MCP refuses a call without a project', async () => {
      const result = await ctx.mcp.getFlowProgressExpectingError({});

      assert.equal(result.isError, true);
    });

    it('REST answers 400 without a project', async () => {
      const res = await ctx.api.flowProgress({});

      assert.equal(res.status, 400);
    });
  });

  describe('the board (GET /api/v1/flow)', () => {
    it('carries the project\'s progress, the same as MCP', async () => {
      await seedFlowProgressProject(ctx.mcp, PROJECT);

      const board = (await ctx.api.flowView({ project: PROJECT })).body;
      const viaMcp = await ctx.mcp.getFlowProgress({ project: PROJECT });

      assert.deepEqual(board.progress, viaMcp);
    });

    it('carries the whole project\'s progress while a card narrows the columns', async () => {
      const card = await addProjectTask(ctx.mcp, 'the card', { project: PROJECT, tags: ['reference'] });
      await addStagedProjectTask(ctx.mcp, 'loose', 'queued', { project: PROJECT });

      const board = (await ctx.api.flowView({ project: PROJECT, card })).body;

      assert.equal(board.progress.total, 1);
    });

    it('carries no progress without a project', async () => {
      await seedFlowProgressProject(ctx.mcp, PROJECT);

      const board = (await ctx.api.flowView({})).body;

      assert.equal(board.progress, null);
    });
  });
});
