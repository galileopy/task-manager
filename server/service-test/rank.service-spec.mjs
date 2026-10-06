// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The manual work order — the order the user wants to work on tasks in, kept as
// a numeric `rank` UDA and changed one move at a time: a task is placed directly
// above (`before`) or below (`after`) an anchor task.
//
// The work order is rank ascending, then every unranked task after the ranked
// ones by urgency (highest first), uuid as the final tiebreak. `workOrder` below
// spells that rule from the outside, so these specs pin what a reader of the
// rows sees, not how the service picks the numbers.
//
// The rank is a Taskwarrior UDA, so it is part of the .taskrc contract: a store
// configured at version 2 must read as missing exactly the rank keys.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONTRACT_BLOCK, CONTRACT_VERSION } from '../../mcp/contract.mjs';
import { TaskService } from '../../mcp/services/TaskService.mjs';
import { loadConfig } from './service-test.config.mjs';
import { createTestContext } from './test-context.mjs';
import { writeStaleContractStore } from './test-store.mjs';
import { addNextTasksByUrgency } from './flows/work-order.flow.mjs';

const RANK_KEYS = ['uda.rank.type', 'uda.rank.label'];
// Taskwarrior keeps six significant digits of a numeric UDA, so a rank is only
// exact as an integer within this bound.
const MAX_EXACT_RANK = 999999;
const MISSING_UUID = '00000000-0000-0000-0000-000000000000';

function workOrder(rows) {
  const rankOf = (t) => (typeof t.rank === 'number' ? t.rank : Infinity);
  return [...rows]
    .sort((a, b) => rankOf(a) - rankOf(b) || b.urgency - a.urgency || a.uuid.localeCompare(b.uuid))
    .map((t) => t.desc);
}

describe('the work order', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const seed = () => addNextTasksByUrgency(ctx.mcp);
  const nextRows = async () => (await ctx.api.dashboard()).body.states.next;
  const order = async () => workOrder(await nextRows());

  describe('before any move', () => {
    it('reads unranked tasks in urgency order, every row carrying a null rank', async () => {
      await seed();

      const rows = await nextRows();

      assert.deepEqual(workOrder(rows), ['A', 'B', 'C']);
      assert.deepEqual(rows.map((t) => t.rank), [null, null, null]);
    });
  });

  describe('MCP move_task', () => {
    it('before: the bottom task moves to the top', async () => {
      const { A, C } = await seed();

      await ctx.mcp.moveTask({ uuid: C, before: A });

      const ordered = await order();
      assert.deepEqual(ordered, ['C', 'A', 'B']);
    });

    it('after: the top task moves down one', async () => {
      const { A, B } = await seed();

      await ctx.mcp.moveTask({ uuid: A, after: B });

      const ordered = await order();
      assert.deepEqual(ordered, ['B', 'A', 'C']);
    });

    it('answers with the stored task, rank included', async () => {
      const { A, C } = await seed();

      const moved = await ctx.mcp.moveTask({ uuid: C, before: A });

      assert.equal(moved.uuid, C);
      assert.equal(typeof moved.rank, 'number');
    });

    const refusals = [
      ['neither anchor', (t) => ({ uuid: t.A }), /exactly one of before, after/],
      ['both anchors', (t) => ({ uuid: t.A, before: t.B, after: t.C }), /exactly one of before, after/],
      ['an unknown anchor', (t) => ({ uuid: t.A, before: MISSING_UUID }), /no task matches/],
    ];
    for (const [name, placement, reason] of refusals) {
      it(`refuses a move naming ${name}, leaving the order as it was`, async () => {
        const tasks = await seed();

        const res = await ctx.mcp.moveTaskExpectingError(placement(tasks));

        const ordered = await order();
        assert.equal(res.isError, true);
        assert.match(res.text, reason);
        assert.deepEqual(ordered, ['A', 'B', 'C']);
      });
    }

    it('refuses a task anchored on itself', async () => {
      const { A } = await seed();

      const res = await ctx.mcp.moveTaskExpectingError({ uuid: A, before: A });

      assert.equal(res.isError, true);
      assert.match(res.text, /anchored on itself/);
    });
  });

  describe('REST POST /api/v1/tasks/:id/move', () => {
    it('before: the bottom task moves to the top, as the MCP tool does', async () => {
      const { A, C } = await seed();

      const res = await ctx.api.moveTask(C, { before: A });

      const ordered = await order();
      assert.equal(res.status, 200);
      assert.deepEqual(ordered, ['C', 'A', 'B']);
    });

    it('after: the top task moves down one, as the MCP tool does', async () => {
      const { A, B } = await seed();

      const res = await ctx.api.moveTask(A, { after: B });

      const ordered = await order();
      assert.equal(res.status, 200);
      assert.deepEqual(ordered, ['B', 'A', 'C']);
    });

    it('answers with the task record, rank included', async () => {
      const { A, C } = await seed();

      const res = await ctx.api.moveTask(C, { before: A });

      assert.equal(res.body.id, C);
      assert.equal(typeof res.body.rank, 'number');
    });

    const badPlacements = [
      ['neither anchor', () => ({})],
      ['both anchors', (t) => ({ before: t.B, after: t.C })],
      ['the task itself', (t) => ({ after: t.A })],
    ];
    for (const [name, placement] of badPlacements) {
      it(`returns 400 on a placement naming ${name}`, async () => {
        const tasks = await seed();

        const res = await ctx.api.moveTask(tasks.A, placement(tasks));

        assert.equal(res.status, 400);
      });
    }

    const unknowns = [
      ['task', (t) => [MISSING_UUID, { before: t.A }]],
      ['anchor', (t) => [t.A, { before: MISSING_UUID }]],
    ];
    for (const [name, move] of unknowns) {
      it(`returns 404 on an unknown ${name}`, async () => {
        const tasks = await seed();

        const res = await ctx.api.moveTask(...move(tasks));

        assert.equal(res.status, 404);
      });
    }

    it('records the move in the event log', async () => {
      const { A, C } = await seed();

      await ctx.api.moveTask(C, { before: A });

      const events = (await ctx.api.events({ task_id: C })).body;
      const moved = events.find((e) => e.type === 'moved');
      assert.ok(moved, `expected a moved event, got ${events.map((e) => e.type)}`);
      assert.deepEqual(moved.payload, { before: A });
    });
  });

  describe('the ranks it writes', () => {
    it('lands a task moved below unranked ones there, the ones it passed keeping their order', async () => {
      const { A, C } = await seed();

      await ctx.mcp.moveTask({ uuid: A, after: C });

      const ordered = await order();
      assert.deepEqual(ordered, ['B', 'C', 'A']);
    });

    it('stays exact over many moves into the same gap: integers, distinct, in bounds', async () => {
      // Arrange
      const { A, B, C } = await seed();
      await ctx.mcp.moveTask({ uuid: A, before: B });
      await ctx.mcp.moveTask({ uuid: B, after: A });

      // Act: each move lands directly under A, so the gap below A halves every
      // time until the ranks there must be respread.
      for (let i = 0; i < 14; i++) {
        const mover = i % 2 === 0 ? C : B;
        await ctx.mcp.moveTask({ uuid: mover, after: A });
      }

      // Assert
      const rows = await nextRows();
      const ranks = rows.map((t) => t.rank);
      assert.deepEqual(workOrder(rows), ['A', 'B', 'C']);
      assert.ok(ranks.every(Number.isInteger), `ranks must be integers: ${ranks}`);
      assert.equal(new Set(ranks).size, ranks.length, `ranks must be distinct: ${ranks}`);
      assert.ok(ranks.every((r) => Math.abs(r) <= MAX_EXACT_RANK), `ranks out of bounds: ${ranks}`);
    });

    it('keeps every rank in bounds when moving to the very top repeatedly', async () => {
      const { A, B, C } = await seed();
      const movers = [C, B, A];

      let top = A;
      for (let i = 0; i < 12; i++) {
        const mover = movers[i % 3];
        await ctx.mcp.moveTask({ uuid: mover, before: top });
        top = mover;
      }

      const ranks = (await nextRows()).map((t) => t.rank).filter((r) => r !== null);
      assert.ok(ranks.every((r) => Number.isInteger(r) && Math.abs(r) <= MAX_EXACT_RANK), `${ranks}`);
    });

    it('orders across buckets: an inbox task moves above a next one', async () => {
      const { A } = await seed();
      const { uuid: inbox } = await ctx.mcp.capture('captured');

      await ctx.mcp.moveTask({ uuid: inbox, before: A });

      const { states } = (await ctx.api.dashboard()).body;
      assert.deepEqual(workOrder([...states.inbox, ...states.next]), ['captured', 'A', 'B', 'C']);
    });
  });
});

describe('the rank in the taskrc contract', () => {
  const { taskBin } = loadConfig();
  let root;
  before(async () => {
    root = await mkdtemp(join(tmpdir(), 'tasks-rank-contract-'));
  });
  after(() => rm(root, { recursive: true, force: true }));

  it('the contract is at version 3 or later and declares rank numeric', () => {
    assert.ok(CONTRACT_VERSION >= 3, `contract-version=${CONTRACT_VERSION}`);
    assert.match(CONTRACT_BLOCK, /^uda\.rank\.type=numeric$/m);
  });

  it('a v2 store reads as missing exactly the rank keys, at the older version', async () => {
    const taskrc = await writeStaleContractStore({ root, version: 2, dropPrefix: 'uda.rank.' });

    const status = await new TaskService({ taskBin, taskrc }).contractStatus();

    assert.equal(status.expectedVersion, CONTRACT_VERSION);
    assert.equal(status.installedVersion, 2);
    assert.equal(status.satisfied, false);
    assert.deepEqual(status.missing, RANK_KEYS);
  });
});
