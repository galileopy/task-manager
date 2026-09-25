// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The coding-work flow stage — where a task sits in inbox → refined → dispatched
// → reviewed → merged. A plain field: this suite pins that it can be written and
// cleared on both transports, that an unknown stage is refused rather than
// stored, that every read surface carries it, and that the ordered stage list
// has one source both transports read. No bucket side effects are expected yet.
//
// The stage is a Taskwarrior UDA, so it is part of the .taskrc contract: a store
// configured before it existed must read as missing exactly those keys, at the
// older version.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FLOW_STAGES } from '../../shared/vocab.js';
import { CONTRACT_BLOCK, CONTRACT_VERSION } from '../../mcp/contract.mjs';
import { TaskService } from '../../mcp/services/TaskService.mjs';
import { loadConfig } from './service-test.config.mjs';
import { createTestContext } from './test-context.mjs';

const EXPECTED_STAGES = ['inbox', 'refined', 'dispatched', 'reviewed', 'merged'];
const FLOWSTAGE_KEYS = ['uda.flowstage.type', 'uda.flowstage.label', 'uda.flowstage.values'];

describe('flow stage', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const nextTask = async (description) =>
    (await ctx.mcp.addTask({ description, tags: ['next'] })).uuid;

  describe('the ordered stage list', () => {
    it('shared vocab spells the stages in flow order', () => {
      assert.deepEqual([...FLOW_STAGES], EXPECTED_STAGES);
    });

    it('MCP list_flow_stages returns the ordered list', async () => {
      const result = await ctx.mcp.listFlowStages();

      assert.deepEqual(result, { stages: EXPECTED_STAGES });
    });

    it('REST GET /api/v1/flow/stages returns the same list', async () => {
      const res = await ctx.api.flowStages();

      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { stages: EXPECTED_STAGES });
    });

    it('the dashboard view model carries the list, so the UI needs no copy of its own', async () => {
      await nextTask('any task');

      const dash = (await ctx.api.dashboard()).body;

      assert.deepEqual(dash.flowStages, EXPECTED_STAGES);
    });
  });

  describe('writing the stage', () => {
    it('MCP modify_task sets and clears it', async () => {
      const uuid = await nextTask('mcp flowstage');

      const set = await ctx.mcp.modifyTask({ uuid, flowstage: 'dispatched' });
      const cleared = await ctx.mcp.modifyTask({ uuid, flowstage: null });

      assert.equal(set.flowstage, 'dispatched');
      assert.equal(cleared.flowstage, undefined);
    });

    it('REST PATCH sets and clears flowStage', async () => {
      const uuid = await nextTask('rest flowstage');

      const set = await ctx.api.patchTask(uuid, { flowStage: 'refined' });
      const cleared = await ctx.api.patchTask(uuid, { flowStage: null });

      assert.equal(set.status, 200);
      assert.equal(set.body.flowStage, 'refined');
      assert.equal(cleared.status, 200);
      assert.equal(cleared.body.flowStage, null);
    });

    it('bulk_modify_tasks sets it on every uuid, via the shared modify schema', async () => {
      const uuids = [await nextTask('bulk a'), await nextTask('bulk b')];

      const results = await ctx.mcp.bulkModifyTasks({ uuids, flowstage: 'reviewed' });

      assert.deepEqual(results.map((r) => r.task.flowstage), ['reviewed', 'reviewed']);
    });

    it('an unknown stage is refused on both transports and nothing is stored', async () => {
      const uuid = await nextTask('bad stage');

      const mcp = await ctx.mcp.modifyTaskExpectingError({ uuid, flowstage: 'shipped' });
      const rest = await ctx.api.patchTask(uuid, { flowStage: 'shipped' });

      const [stored] = await ctx.mcp.getTask({ uuid });
      assert.equal(mcp.isError, true);
      assert.equal(rest.status, 400);
      assert.match(rest.body.detail, /flowStage/);
      assert.equal(stored.flowstage, undefined);
    });

    it('setting a stage leaves the GTD bucket alone', async () => {
      const uuid = await nextTask('no side effects');

      const res = await ctx.api.patchTask(uuid, { flowStage: 'merged' });

      assert.equal(res.body.status, 'next');
    });
  });

  describe('reading the stage', () => {
    it('the task record carries flowStage, null when unset', async () => {
      const staged = await nextTask('staged');
      const unstaged = await nextTask('unstaged');
      await ctx.mcp.modifyTask({ uuid: staged, flowstage: 'refined' });

      const withStage = (await ctx.api.getTask(staged)).body;
      const withoutStage = (await ctx.api.getTask(unstaged)).body;

      assert.equal(withStage.flowStage, 'refined');
      assert.equal(withoutStage.flowStage, null);
    });

    it('the dashboard row carries flowStage', async () => {
      const uuid = await nextTask('dashboard staged');
      await ctx.mcp.modifyTask({ uuid, flowstage: 'dispatched' });

      const dash = (await ctx.api.dashboard()).body;

      const row = dash.states.next.find((r) => r.uuid === uuid);
      assert.equal(row.flowStage, 'dispatched');
    });
  });
});

// A store written by contract v1 — every key but the flow stage's, under the v1
// version marker — is what an existing install looks like after this upgrade.
describe('the flow stage in the taskrc contract', () => {
  const { taskBin } = loadConfig();
  let root;
  before(async () => {
    root = await mkdtemp(join(tmpdir(), 'tasks-flowstage-contract-'));
  });
  after(() => rm(root, { recursive: true, force: true }));

  const v1Block = () =>
    CONTRACT_BLOCK.split('\n')
      .filter((line) => !line.startsWith('uda.flowstage.'))
      .join('\n')
      .replace(/^# contract-version=\d+$/m, '# contract-version=1');

  const v1Store = async () => {
    const dataDir = join(root, 'task');
    const taskrc = join(root, 'taskrc');
    await mkdir(dataDir, { recursive: true });
    await writeFile(taskrc, `data.location=${dataDir}\n\n${v1Block()}\n`);
    return new TaskService({ taskBin, taskrc });
  };

  it('the contract is at version 2 and declares the stages in flow order', () => {
    const [, values] = /^uda\.flowstage\.values=(.*)$/m.exec(CONTRACT_BLOCK) ?? [];

    assert.equal(CONTRACT_VERSION, 2);
    assert.deepEqual(values?.split(','), EXPECTED_STAGES);
  });

  it('a v1 store reads as missing exactly the flow stage keys, at the older version', async () => {
    const status = await (await v1Store()).contractStatus();

    assert.equal(status.expectedVersion, 2);
    assert.equal(status.installedVersion, 1);
    assert.equal(status.satisfied, false);
    assert.deepEqual(status.missing, FLOWSTAGE_KEYS);
  });
});
