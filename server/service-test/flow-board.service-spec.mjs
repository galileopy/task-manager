// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The Flow board's read: every task carrying a flow stage, one column per
// stage in flow order, whatever bucket the task sits in. Bucket views answer
// "what do I do today"; this one answers "where is each dispatched ticket".
//
// Blocked is a marker, not a stage: a staged task waiting on someone other than
// its stage's own default blocker (dispatched → agent, in-review → reviewers) is
// stuck on that someone.
//
// GET /api/v1/flow reads TaskService.flowTasks; the MCP twin (list_flow_tasks,
// whose project filter flow-tools pins) comes with its own spec.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { assertDecoratedRow, FLOW_STAGE_ORDER } from './decorated-row-assertion.mjs';

const ABSENT = '00000000-0000-4000-8000-000000000000';
const PROJECT = 'flowproj';

describe('the Flow board (GET /api/v1/flow)', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const card = async (description = 'the card', project = PROJECT) =>
    (await ctx.mcp.addTask({ description, tags: ['reference'], project })).uuid;

  const nextTask = async (description, { parent, project = PROJECT } = {}) => {
    const { uuid } = await ctx.mcp.addTask({ description, tags: ['next'], project });
    if (parent) await ctx.mcp.modifyTask({ uuid, gtdparent: parent });
    return uuid;
  };

  const staged = async (description, stage, placement) => {
    const uuid = await nextTask(description, placement);
    await ctx.mcp.setFlowstage({ uuid, stage });
    return uuid;
  };

  const loadBoard = async (query = { project: PROJECT }) => {
    const res = await ctx.api.flowView(query);
    assert.equal(res.status, 200);
    return res.body;
  };

  const column = (body, stage) => body.columns.find((c) => c.stage === stage);
  const uuidsIn = (body, stage) => column(body, stage).tasks.map((t) => t.uuid);
  const rowOf = (body, uuid) =>
    body.columns.flatMap((c) => c.tasks).find((t) => t.uuid === uuid);

  describe('columns', () => {
    it('answers one column per stage in flow order, empty ones included', async () => {
      await staged('dispatched one', 'dispatched');

      const body = await loadBoard();

      assert.deepEqual(body.flowStages, FLOW_STAGE_ORDER);
      assert.deepEqual(body.columns.map((c) => c.stage), FLOW_STAGE_ORDER);
      assert.deepEqual(uuidsIn(body, 'queued'), []);
      assert.equal(uuidsIn(body, 'dispatched').length, 1);
    });

    it('a task with no flow stage never appears', async () => {
      const plain = await nextTask('plain next task');
      const flow = await staged('refined one', 'refined');

      const body = await loadBoard();
      const all = body.columns.flatMap((c) => c.tasks.map((t) => t.uuid));

      assert.deepEqual(all, [flow]);
      assert.equal(all.includes(plain), false);
    });

    it('a merged (completed) task stays on the board under merged', async () => {
      const merged = await staged('shipped', 'merged');

      const body = await loadBoard();

      assert.deepEqual(uuidsIn(body, 'merged'), [merged]);
      assert.match(rowOf(body, merged).cardClass, /\bdone\b/);
    });

    it('a deleted task is left out', async () => {
      const dropped = await staged('dropped', 'refined');
      await ctx.mcp.deleteTask(dropped);

      const body = await loadBoard();

      assert.deepEqual(uuidsIn(body, 'refined'), []);
    });

    // A future `wait` takes the task out of the pending export; it is still a
    // ticket in the pipeline.
    it('a staged task asleep in the tickler stays on the board', async () => {
      const asleep = await staged('later', 'refined');
      await ctx.mcp.setTickler(asleep, '2099-01-01');

      const body = await loadBoard();

      assert.deepEqual(uuidsIn(body, 'refined'), [asleep]);
    });

    it('orders a column by the [n/N] chain prefix', async () => {
      const parent = await card();
      const second = await staged('[2/2] b', 'dispatched', { parent });
      const first = await staged('[1/2] a', 'dispatched', { parent });

      const body = await loadBoard();

      assert.deepEqual(uuidsIn(body, 'dispatched'), [first, second]);
    });

    it('rows are decorated rows carrying blocked and their card', async () => {
      const parent = await card();
      const child = await staged('[1/1] child', 'refined', { parent });
      const loose = await staged('loose', 'refined');

      const body = await loadBoard();

      body.columns.flatMap((c) => c.tasks).forEach(assertDecoratedRow);
      assert.equal(rowOf(body, child).cardUuid, parent);
      assert.equal(rowOf(body, child).blocked, false);
      assert.equal(rowOf(body, loose).cardUuid, null);
    });
  });

  describe('blocked', () => {
    it('a dispatched task waiting on the agent is not blocked', async () => {
      const uuid = await staged('working', 'dispatched');

      assert.equal(rowOf(await loadBoard(), uuid).blocked, false);
    });

    it('a dispatched task waiting on someone else is blocked', async () => {
      const uuid = await staged('stuck', 'dispatched');
      await ctx.mcp.modifyTask({ uuid, waitingon: 'galileo' });

      const row = rowOf(await loadBoard(), uuid);

      assert.equal(row.blocked, true);
      assert.equal(row.waitingOn, 'galileo');
    });

    // refined files the task in next and names no blocker, so any blocker is
    // one the stage does not expect.
    it('a refined task moved to waiting on someone is blocked', async () => {
      const uuid = await staged('needs input', 'refined');
      await ctx.mcp.clarify({ uuid, bucket: 'waiting', waitingOn: 'galileo' });

      assert.equal(rowOf(await loadBoard(), uuid).blocked, true);
    });

    it('a refined task in next is not blocked', async () => {
      const uuid = await staged('ready to go', 'refined');

      assert.equal(rowOf(await loadBoard(), uuid).blocked, false);
    });
  });

  describe('cards', () => {
    it('lists every card that parents a flow task, with its flow-task count', async () => {
      const parent = await card('Dispatch card');
      await staged('[1/2] a', 'refined', { parent });
      await staged('[2/2] b', 'merged', { parent });
      await nextTask('[3/3] not on the flow', { parent });
      await card('a card with no flow tasks');

      const body = await loadBoard();

      assert.deepEqual(body.cards, [
        { uuid: parent, desc: 'Dispatch card', project: 'flowproj', count: 2 },
      ]);
    });

    it('skips a gtdparent that names no task', async () => {
      await staged('orphan', 'refined', { parent: ABSENT });

      const body = await loadBoard();

      assert.deepEqual(body.cards, []);
      assert.equal(uuidsIn(body, 'refined').length, 1);
    });
  });

  describe('the card filter', () => {
    it('narrows the columns to one card\'s tasks, by a uuid prefix', async () => {
      const mine = await card('mine');
      const theirs = await card('theirs');
      const kept = await staged('kept', 'dispatched', { parent: mine });
      await staged('other', 'dispatched', { parent: theirs });
      await staged('loose', 'refined');

      const body = await loadBoard({ project: PROJECT, card: mine.slice(0, 8) });

      assert.deepEqual(uuidsIn(body, 'dispatched'), [kept]);
      assert.deepEqual(uuidsIn(body, 'refined'), []);
      assert.deepEqual(body.columns.map((c) => c.stage), FLOW_STAGE_ORDER);
    });

    it('still lists every card in the project, so the picker can switch', async () => {
      const mine = await card('mine');
      const theirs = await card('theirs');
      await staged('kept', 'dispatched', { parent: mine });
      await staged('other', 'dispatched', { parent: theirs });

      const body = await loadBoard({ project: PROJECT, card: mine });

      assert.deepEqual(body.cards.map((c) => c.uuid).sort(), [mine, theirs].sort());
    });

    it('an empty card is no filter (the picker\'s "All cards")', async () => {
      const loose = await staged('loose', 'refined');

      const body = await loadBoard({ project: PROJECT, card: '' });

      assert.deepEqual(uuidsIn(body, 'refined'), [loose]);
    });

    it('input that is not uuid-shaped matches nothing rather than being lexed as a filter', async () => {
      await staged('a task project:x must not reach', 'refined');

      const body = await loadBoard({ project: PROJECT, card: 'project:x' });

      assert.deepEqual(body.columns.flatMap((c) => c.tasks), []);
    });
  });

  describe('the project', () => {
    it('narrows the columns to the project\'s tickets, subprojects included', async () => {
      const own = await staged('own', 'refined', { project: 'alpha' });
      const sub = await staged('sub', 'refined', { project: 'alpha.web' });
      await staged('elsewhere', 'refined', { project: 'beta' });

      const body = await loadBoard({ project: 'alpha' });

      assert.deepEqual(uuidsIn(body, 'refined').sort(), [own, sub].sort());
      assert.deepEqual(body.columns.map((c) => c.stage), FLOW_STAGE_ORDER);
    });

    it('lists only the project\'s cards', async () => {
      const mine = await card('mine', 'alpha');
      const theirs = await card('theirs', 'beta');
      await staged('kept', 'refined', { parent: mine, project: 'alpha' });
      await staged('other', 'refined', { parent: theirs, project: 'beta' });

      const body = await loadBoard({ project: 'alpha' });

      assert.deepEqual(body.cards.map((c) => c.uuid), [mine]);
    });

    it('answers no tickets and no cards without a project', async () => {
      const parent = await card();
      await staged('[1/1] a', 'refined', { parent });

      const body = await loadBoard({});

      assert.deepEqual(body.columns.map((c) => c.stage), FLOW_STAGE_ORDER);
      assert.deepEqual(body.columns.flatMap((c) => c.tasks), []);
      assert.deepEqual(body.cards, []);
    });

    describe('the project list', () => {
      const stageAcrossProjects = async () => {
        await staged('a1', 'refined', { project: 'beta' });
        await staged('a2', 'dispatched', { project: 'beta' });
        await staged('b1', 'queued', { project: 'alpha' });
        await staged('b2', 'merged', { project: 'alpha' });
        await staged('c1', 'merged', { project: 'gamma' });
        await nextTask('not on the flow', { project: 'delta' });
      };
      const OPEN_PROJECTS = [
        { name: 'alpha', count: 1 },
        { name: 'beta', count: 2 },
      ];

      it('lists the projects with open flow work and their open-ticket counts, by name', async () => {
        await stageAcrossProjects();

        const body = await loadBoard({});

        assert.deepEqual(body.projects, OPEN_PROJECTS);
      });

      it('lists every such project while one is picked', async () => {
        await stageAcrossProjects();

        const body = await loadBoard({ project: 'alpha' });

        assert.deepEqual(body.projects, OPEN_PROJECTS);
      });
    });
  });
});
