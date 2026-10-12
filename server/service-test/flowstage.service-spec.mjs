// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The coding-work flow stage — where a task sits among the store's stages (by
// default queued → refined → dispatched → self-review → in-review → merged).
// This suite pins that the general edit (modify / bulk / PATCH) cannot write it
// on either transport — set_flowstage is the only way in and its null the only
// way out — that every read surface carries it, and that the ordered stage list
// has one source both transports read. The bucket each
// stage files is flow-stage-transitions.service-spec.mjs.
//
// The stage is a Taskwarrior UDA, so it is part of the .taskrc contract: a store
// configured before it existed must read as missing exactly those keys, at the
// older version.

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
import { FLOW_STAGE_ORDER } from './decorated-row-assertion.mjs';

const EXPECTED_FILING = {
  queued: { bucket: 'next' },
  refined: { bucket: 'next' },
  dispatched: { bucket: 'waiting', waitingon: 'agent' },
  'self-review': { bucket: 'next' },
  'in-review': { bucket: 'waiting', waitingon: 'reviewers' },
  merged: { completes: true },
};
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
    it('MCP list_flow_stages returns the contract\'s default stages and how each files', async () => {
      const result = await ctx.mcp.listFlowStages();

      assert.deepEqual(result, { stages: FLOW_STAGE_ORDER, filing: EXPECTED_FILING });
    });

    it('REST GET /api/v1/flow/stages returns the same stages and filing', async () => {
      const res = await ctx.api.flowStages();

      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { stages: FLOW_STAGE_ORDER, filing: EXPECTED_FILING });
    });

    it('the dashboard view model carries the list, so the UI needs no copy of its own', async () => {
      await nextTask('any task');

      const dash = (await ctx.api.dashboard()).body;

      assert.deepEqual(dash.flowStages, FLOW_STAGE_ORDER);
    });
  });

  // The stage moves only together with its bucket, so the general edit cannot
  // write it on either transport: set_flowstage is the one way in, and its null
  // is the one way out.
  describe('modify does not write the stage', () => {
    const stagedTask = async (description, stage) => {
      const uuid = await nextTask(description);
      await ctx.mcp.setFlowstage({ uuid, stage });
      return uuid;
    };

    it('MCP modify_task refuses flowstage as an unknown parameter and writes nothing', async () => {
      const uuid = await stagedTask('mcp modify stage', 'refined');

      const set = await ctx.mcp.modifyTaskExpectingError({ uuid, flowstage: 'dispatched' });
      const clear = await ctx.mcp.modifyTaskExpectingError({ uuid, flowstage: null });

      const [stored] = await ctx.mcp.getTask({ uuid });
      assert.equal(set.isError, true);
      assert.match(set.text, /flowstage/);
      assert.equal(clear.isError, true);
      assert.equal(stored.flowstage, 'refined');
    });

    it('MCP bulk_modify_tasks refuses flowstage and writes nothing', async () => {
      const uuids = [await nextTask('bulk a'), await nextTask('bulk b')];

      const res = await ctx.mcp.bulkModifyTasksExpectingError({ uuids, flowstage: 'in-review' });

      const stored = await Promise.all(uuids.map(async (uuid) => (await ctx.mcp.getTask({ uuid }))[0]));
      assert.equal(res.isError, true);
      assert.match(res.text, /flowstage/);
      assert.deepEqual(stored.map((t) => t.flowstage), [undefined, undefined]);
    });

    it('REST PATCH naming flowStage answers 400 and writes nothing', async () => {
      const uuid = await stagedTask('rest patch stage', 'refined');

      const set = await ctx.api.patchTask(uuid, { flowStage: 'dispatched' });
      const clear = await ctx.api.patchTask(uuid, { flowStage: null });

      const stored = (await ctx.api.getTask(uuid)).body;
      assert.equal(set.status, 400);
      assert.match(set.body.detail, /set_flowstage/);
      assert.equal(clear.status, 400);
      assert.equal(stored.flowStage, 'refined');
      assert.equal(stored.status, 'next');
    });

    it('REST PATCH status:dropped naming flowStage answers 400 and leaves the task pending', async () => {
      const uuid = await stagedTask('rest drop stage', 'refined');

      const res = await ctx.api.patchTask(uuid, { status: 'dropped', flowStage: null });

      const stored = (await ctx.api.getTask(uuid)).body;
      assert.equal(res.status, 400);
      assert.match(res.body.detail, /set_flowstage/);
      assert.equal(stored.status, 'next');
      assert.equal(stored.flowStage, 'refined');
    });

    it('REST POST /tasks/bulk naming flowStage answers 400 and writes nothing', async () => {
      const uuids = [await nextTask('rest bulk a'), await nextTask('rest bulk b')];

      const res = await ctx.api.bulkModify({ uuids, flowStage: 'in-review' });

      const stored = await Promise.all(uuids.map(async (uuid) => (await ctx.api.getTask(uuid)).body));
      assert.equal(res.status, 400);
      assert.match(res.body.detail, /set_flowstage/);
      assert.deepEqual(stored.map((t) => t.flowStage), [null, null]);
    });
  });

  // Leaving the flow clears the stage and nothing else: a dispatched task stays
  // filed where it was, blocker included.
  describe('set_flowstage null leaves the flow', () => {
    it('MCP clears the stage and keeps the bucket and blocker', async () => {
      const uuid = await nextTask('mcp leave flow');
      await ctx.mcp.setFlowstage({ uuid, stage: 'dispatched' });

      const left = await ctx.mcp.setFlowstage({ uuid, stage: null });

      assert.equal(left.flowstage, undefined);
      assert.deepEqual(left.tags, ['waiting']);
      assert.equal(left.waitingon, 'agent');
    });

    it('REST POST /flowstage {stage: null} clears the stage and keeps the bucket and blocker', async () => {
      const uuid = await nextTask('rest leave flow');
      await ctx.api.setFlowStage(uuid, 'dispatched');

      const res = await ctx.api.setFlowStage(uuid, null);

      assert.equal(res.status, 200);
      assert.equal(res.body.flowStage, null);
      assert.equal(res.body.status, 'waiting');
      assert.equal(res.body.waitingOn, 'agent');
    });

    it('a stage-less task is left as it was', async () => {
      const uuid = await nextTask('never staged');

      const res = await ctx.api.setFlowStage(uuid, null);

      assert.equal(res.status, 200);
      assert.equal(res.body.flowStage, null);
      assert.equal(res.body.status, 'next');
    });
  });

  describe('reading the stage', () => {
    it('the task record carries flowStage, null when unset', async () => {
      const staged = await nextTask('staged');
      const unstaged = await nextTask('unstaged');
      await ctx.mcp.setFlowstage({ uuid: staged, stage: 'refined' });

      const withStage = (await ctx.api.getTask(staged)).body;
      const withoutStage = (await ctx.api.getTask(unstaged)).body;

      assert.equal(withStage.flowStage, 'refined');
      assert.equal(withoutStage.flowStage, null);
    });

    it('the dashboard row carries flowStage', async () => {
      const uuid = await nextTask('dashboard staged');
      await ctx.mcp.setFlowstage({ uuid, stage: 'refined' });

      const dash = (await ctx.api.dashboard()).body;

      const row = dash.states.next.find((r) => r.uuid === uuid);
      assert.equal(row.flowStage, 'refined');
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

  const v1Store = async () => {
    const taskrc = await writeStaleContractStore({ root, version: 1, dropPrefix: 'uda.flowstage.' });
    return new TaskService({ taskBin, taskrc });
  };

  it('the contract is at version 2 or later and declares the stages in flow order', () => {
    const [, values] = /^uda\.flowstage\.values=(.*)$/m.exec(CONTRACT_BLOCK) ?? [];

    assert.ok(CONTRACT_VERSION >= 2, `contract-version=${CONTRACT_VERSION}`);
    assert.deepEqual(values?.split(','), FLOW_STAGE_ORDER);
  });

  it('a v1 store reads as missing exactly the flow stage keys, at the older version', async () => {
    const status = await (await v1Store()).contractStatus();

    assert.equal(status.expectedVersion, CONTRACT_VERSION);
    assert.equal(status.installedVersion, 1);
    assert.equal(status.satisfied, false);
    assert.deepEqual(status.missing, FLOWSTAGE_KEYS);
  });
});
