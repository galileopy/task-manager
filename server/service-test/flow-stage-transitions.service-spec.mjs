// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Setting a task's flow stage also files it in the bucket that stage implies,
// in one call, by the contract's default stages: queued, refined and
// self-review are the task's own next actions, dispatched waits on the agent,
// in-review waits on the reviewers, and merged is the end of the ticket, so it
// completes the task. A store's own stages are flow-config.service-spec.mjs.
//
// The move is one modify, so every bucket guard applies to it, and a refusal
// leaves the stage as it was — a started task cannot be parked by advancing it
// to a waiting stage, and its flowstage must not read as advanced either.
//
// Both transports: the set_flowstage tool and POST /api/v1/tasks/:id/flowstage,
// thin over TaskService.setFlowStage. The route also logs the move. Completing
// a flow task (complete_task, POST /api/v1/tasks/:id/complete) merges it too.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { captureStagedTask } from './flows/flow-task.flow.mjs';
import { FLOW_STAGE_ORDER } from './decorated-row-assertion.mjs';

const ABSENT = '00000000-0000-4000-8000-000000000000';

describe('setting a task\'s flow stage', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const inboxTask = async (description) => (await ctx.mcp.capture(description)).uuid;

  describe('each stage lands its bucket', () => {
    // [stage, bucket tag, blocker] — the stage→bucket map as the caller sees it.
    const CASES = [
      ['queued', 'next', undefined],
      ['refined', 'next', undefined],
      ['dispatched', 'waiting', 'agent'],
      ['self-review', 'next', undefined],
      ['in-review', 'waiting', 'reviewers'],
    ];

    for (const [stage, tag, blocker] of CASES) {
      it(`MCP set_flowstage ${stage} files the task under ${tag}`, async () => {
        const uuid = await inboxTask(`mcp ${stage}`);

        const task = await ctx.mcp.setFlowstage({ uuid, stage });

        assert.equal(task.flowstage, stage);
        assert.ok(task.tags.includes(tag), `expected ${tag}, got ${task.tags}`);
        assert.ok(!task.tags.includes('in'), 'out of the inbox');
        assert.equal(task.waitingon, blocker);
      });

      it(`REST POST /flowstage ${stage} files the task under ${tag}`, async () => {
        const uuid = await inboxTask(`rest ${stage}`);

        const res = await ctx.api.setFlowStage(uuid, stage);

        assert.equal(res.status, 200);
        assert.equal(res.body.flowStage, stage);
        assert.equal(res.body.status, tag);
        assert.equal(res.body.waitingOn, blocker ?? null);
      });
    }

    it('leaving a waiting stage clears the blocker', async () => {
      const uuid = await captureStagedTask(ctx.mcp, 'in-review back to refined', 'in-review');

      const viaMcp = await ctx.mcp.setFlowstage({ uuid, stage: 'refined' });
      await ctx.api.setFlowStage(uuid, 'dispatched');
      const viaRest = await ctx.api.setFlowStage(uuid, 'queued');

      assert.deepEqual(viaMcp.tags, ['next']);
      assert.equal(viaMcp.waitingon, undefined);
      assert.equal(viaRest.body.status, 'next');
      assert.equal(viaRest.body.waitingOn, null);
    });

    it('moving between waiting stages re-names the blocker', async () => {
      const uuid = await inboxTask('dispatched then in-review');
      await ctx.api.setFlowStage(uuid, 'dispatched');

      const res = await ctx.api.setFlowStage(uuid, 'in-review');

      assert.equal(res.body.status, 'waiting');
      assert.equal(res.body.waitingOn, 'reviewers');
    });
  });

  describe('merged', () => {
    it('MCP set_flowstage merged completes the task and stamps the stage', async () => {
      const uuid = await captureStagedTask(ctx.mcp, 'mcp merged', 'in-review');

      const task = await ctx.mcp.setFlowstage({ uuid, stage: 'merged' });

      assert.equal(task.status, 'completed');
      assert.equal(task.flowstage, 'merged');
    });

    it('REST merged answers the completed task', async () => {
      const uuid = await inboxTask('rest merged');

      const res = await ctx.api.setFlowStage(uuid, 'merged');
      const stored = (await ctx.api.getTask(uuid)).body;

      assert.equal(res.status, 200);
      assert.equal(res.body.status, 'done');
      assert.equal(stored.status, 'done');
      assert.equal(stored.flowStage, 'merged');
    });

    // Merging leaves every bucket: a completed ticket carrying `waiting` and
    // its reviewers would reopen into a wait on nobody.
    it('MCP set_flowstage merged drops the bucket tag and the blocker', async () => {
      const uuid = await captureStagedTask(ctx.mcp, 'mcp merged residue', 'in-review');

      const task = await ctx.mcp.setFlowstage({ uuid, stage: 'merged' });

      assert.deepEqual(task.tags ?? [], []);
      assert.equal(task.waitingon, undefined);
    });

    it('REST merged drops the bucket tag and the blocker', async () => {
      const uuid = await inboxTask('rest merged residue');
      await ctx.api.setFlowStage(uuid, 'in-review');

      await ctx.api.setFlowStage(uuid, 'merged');

      const [stored] = await ctx.mcp.getTask({ uuid });
      assert.deepEqual(stored.tags ?? [], []);
      assert.equal(stored.waitingon, undefined);
    });

    // A ticket completed before completion meant merged sits closed at its old
    // stage — arranged through the raw CLI, since no tool can produce it now.
    // Setting the closing stage on it stamps the stage and clears the residue,
    // with no second completion: it stays completed, its end date untouched.
    const staleCompleted = async (description) => {
      const uuid = await captureStagedTask(ctx.mcp, description, 'in-review');
      await ctx.seed([uuid, 'done']);
      return (await ctx.mcp.getTask({ uuid }))[0];
    };

    it('MCP set_flowstage merged on an already-completed ticket stamps the stage only', async () => {
      const stale = await staleCompleted('mcp stale in-review');

      const task = await ctx.mcp.setFlowstage({ uuid: stale.uuid, stage: 'merged' });

      assert.equal(task.status, 'completed');
      assert.equal(task.flowstage, 'merged');
      assert.equal(task.end, stale.end);
      assert.deepEqual(task.tags ?? [], []);
      assert.equal(task.waitingon, undefined);
    });

    it('REST merged on an already-completed ticket stamps the stage only', async () => {
      const stale = await staleCompleted('rest stale in-review');

      const res = await ctx.api.setFlowStage(stale.uuid, 'merged');

      const [stored] = await ctx.mcp.getTask({ uuid: stale.uuid });
      assert.equal(res.status, 200);
      assert.equal(res.body.flowStage, 'merged');
      assert.equal(stored.status, 'completed');
      assert.equal(stored.end, stale.end);
      assert.equal(stored.waitingon, undefined);
    });
  });

  // Completing a flow task means it merged: complete_task and the REST complete
  // route close it at the closing stage, the same record set_flowstage merged
  // leaves. A task off the flow completes as plain GTD, tags and all.
  describe('completing a flow task merges it', () => {
    const dispatchedTask = async (description) => {
      const uuid = await inboxTask(description);
      await ctx.mcp.setFlowstage({ uuid, stage: 'dispatched' });
      return uuid;
    };

    it('MCP complete_task on a dispatched task completes it at merged', async () => {
      const uuid = await dispatchedTask('mcp complete flow');

      const task = await ctx.mcp.completeTask(uuid);

      assert.equal(task.status, 'completed');
      assert.equal(task.flowstage, 'merged');
      assert.deepEqual(task.tags ?? [], []);
      assert.equal(task.waitingon, undefined);
    });

    it('REST POST /complete on a dispatched task completes it at merged', async () => {
      const uuid = await dispatchedTask('rest complete flow');

      const res = await ctx.api.done(uuid);

      const [stored] = await ctx.mcp.getTask({ uuid });
      assert.equal(res.status, 200);
      assert.equal(res.body.status, 'done');
      assert.equal(res.body.flowStage, 'merged');
      assert.equal(stored.flowstage, 'merged');
      assert.equal(stored.waitingon, undefined);
    });

    it('MCP complete_task on a task off the flow leaves it unstaged and keeps its tags', async () => {
      const uuid = (await ctx.mcp.addTask({ description: 'mcp plain complete', tags: ['next'] })).uuid;

      const task = await ctx.mcp.completeTask(uuid);

      assert.equal(task.status, 'completed');
      assert.equal(task.flowstage, undefined);
      assert.deepEqual(task.tags, ['next']);
    });

    it('REST POST /complete on a task off the flow leaves it unstaged', async () => {
      const uuid = (await ctx.mcp.addTask({ description: 'rest plain complete', tags: ['next'] })).uuid;

      const res = await ctx.api.done(uuid);

      assert.equal(res.status, 200);
      assert.equal(res.body.status, 'done');
      assert.equal(res.body.flowStage, null);
    });
  });

  describe('refusals', () => {
    it('an unknown stage is refused on both transports and writes nothing', async () => {
      const uuid = await inboxTask('bad stage');

      const mcp = await ctx.mcp.setFlowstageExpectingError({ uuid, stage: 'shipped' });
      const rest = await ctx.api.setFlowStage(uuid, 'shipped');
      const stored = (await ctx.api.getTask(uuid)).body;

      assert.equal(mcp.isError, true);
      assert.equal(rest.status, 400);
      assert.match(rest.body.detail, new RegExp(FLOW_STAGE_ORDER.join(', ')));
      assert.equal(stored.flowStage, null);
      assert.equal(stored.status, 'inbox');
    });

    // Contract v4 renamed the first stage; the old name is not an alias. It also
    // names the GTD inbox, which is exactly why the stage stopped using it.
    it('the retired stage name inbox is refused on both transports', async () => {
      const uuid = await inboxTask('retired stage');

      const mcp = await ctx.mcp.setFlowstageExpectingError({ uuid, stage: 'inbox' });
      const rest = await ctx.api.setFlowStage(uuid, 'inbox');
      const stored = (await ctx.api.getTask(uuid)).body;

      assert.equal(mcp.isError, true);
      assert.equal(rest.status, 400);
      assert.equal(stored.flowStage, null);
    });

    it('an unknown uuid is a not-found on both transports', async () => {
      const mcp = await ctx.mcp.setFlowstageExpectingError({ uuid: ABSENT, stage: 'refined' });
      const rest = await ctx.api.setFlowStage(ABSENT, 'refined');

      assert.equal(mcp.isError, true);
      assert.equal(rest.status, 404);
    });

    it('a started task advanced to dispatched is refused and keeps its stage', async () => {
      const uuid = await inboxTask('started then dispatched');
      await ctx.mcp.setFlowstage({ uuid, stage: 'refined' });
      await ctx.mcp.startTask(uuid);

      const mcp = await ctx.mcp.setFlowstageExpectingError({ uuid, stage: 'dispatched' });
      const rest = await ctx.api.setFlowStage(uuid, 'in-review');
      const stored = (await ctx.api.getTask(uuid)).body;

      assert.equal(mcp.isError, true);
      assert.match(mcp.text, /stop the task/);
      assert.equal(rest.status, 400);
      assert.equal(stored.flowStage, 'refined');
      assert.equal(stored.status, 'next');
      assert.equal(stored.waitingOn, null);
    });
  });

  describe('the event log', () => {
    it('records flowstage_set with the stage', async () => {
      const uuid = await inboxTask('event refined');

      await ctx.api.setFlowStage(uuid, 'refined');

      const events = (await ctx.api.events({ task_id: uuid })).body;
      const set = events.find((e) => e.type === 'flowstage_set');
      assert.ok(set, `expected a flowstage_set event, got ${events.map((e) => e.type)}`);
      assert.deepEqual(set.payload, { stage: 'refined' });
    });

    it('merged records the completion too', async () => {
      const uuid = await inboxTask('event merged');

      await ctx.api.setFlowStage(uuid, 'merged');

      const types = (await ctx.api.events({ task_id: uuid })).body.map((e) => e.type);
      assert.ok(types.includes('flowstage_set'), `got ${types}`);
      assert.ok(types.includes('completed'), `got ${types}`);
    });

    it('a refused move records nothing', async () => {
      const uuid = await inboxTask('event refused');

      await ctx.api.setFlowStage(uuid, 'shipped');

      const types = (await ctx.api.events({ task_id: uuid })).body.map((e) => e.type);
      assert.ok(!types.includes('flowstage_set'), `got ${types}`);
    });
  });

  describe('a reference card', () => {
    // No special-casing: a card is a task, and staging it re-files it like any
    // other — the caller asked for the stage's bucket.
    it('takes a stage like any task, on both transports', async () => {
      const { uuid } = await ctx.mcp.addTask({ description: 'a card', tags: ['reference'] });

      const viaMcp = await ctx.mcp.setFlowstage({ uuid, stage: 'refined' });
      const viaRest = await ctx.api.setFlowStage(uuid, 'dispatched');

      assert.equal(viaMcp.flowstage, 'refined');
      assert.equal(viaRest.status, 200);
      assert.equal(viaRest.body.flowStage, 'dispatched');
    });
  });
});
