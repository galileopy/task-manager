// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// GET /api/v1/dashboard partition contract: pending tasks are filed into
// inProgress / next / inbox / waiting / someday by their GTD tags and started
// state, and the chip counts match the bucket sizes.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { assertDecoratedRow, FLOW_STAGE_ORDER } from './decorated-row-assertion.mjs';

describe('dashboard partition', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('files each task into the bucket its tag names', async () => {
    const inbox = await ctx.mcp.addTask({ description: 'inbox item', tags: ['in'] });
    const next = await ctx.mcp.addTask({ description: 'next item', tags: ['next'] });
    const waiting = await ctx.mcp.addTask({ description: 'waiting item', tags: ['waiting'] });
    const someday = await ctx.mcp.addTask({ description: 'someday item', tags: ['someday'] });

    const dash = (await ctx.api.dashboard()).body;
    assert.equal(dash.states.inbox.some((t) => t.uuid === inbox.uuid), true);
    assert.equal(dash.states.next.some((t) => t.uuid === next.uuid), true);
    assert.equal(dash.states.waiting.some((t) => t.uuid === waiting.uuid), true);
    assert.equal(dash.states.someday.some((t) => t.uuid === someday.uuid), true);

    assert.equal(dash.counts.inbox, 1);
    assert.equal(dash.counts.next, 1);
    assert.equal(dash.counts.waiting, 1);
    assert.equal(dash.counts.someday, 1);
  });

  it('pins a started task under In progress, out of its tag bucket', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'work in progress', tags: ['next'] });
    await ctx.mcp.startTask(uuid);

    const dash = (await ctx.api.dashboard()).body;
    assert.equal(dash.inProgress.tasks.some((t) => t.uuid === uuid), true);
    assert.equal(dash.states.next.some((t) => t.uuid === uuid), false);
  });

  it('treats an untagged capture as inbox so it is never dropped', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'no tags at all' });

    const dash = (await ctx.api.dashboard()).body;
    assert.equal(dash.states.inbox.some((t) => t.uuid === uuid), true);
  });

  // A tickler is asleep until its date arrives. Taskwarrior itself hides one
  // deferred via `wait` (a future wait leaves status:pending), but a tickler
  // whose return date sits only in `due` stays pending — so the partition has
  // to gate on the date rather than assume the store already filtered it.
  it('keeps a tickler out of the inbox while its due date is in the future', async () => {
    const { uuid } = await ctx.mcp.addTask({
      description: 'sleeping tickler',
      tags: ['tick'],
      due: '2099-01-01',
    });

    const dash = (await ctx.api.dashboard()).body;
    assert.equal(dash.states.inbox.some((t) => t.uuid === uuid), false);
    assert.equal(dash.counts.inbox, 0);
  });

  it('resurfaces a tickler in the inbox once its due date has passed', async () => {
    const { uuid } = await ctx.mcp.addTask({
      description: 'woken tickler',
      tags: ['tick'],
      due: '2020-01-01',
    });

    const dash = (await ctx.api.dashboard()).body;
    assert.equal(dash.states.inbox.some((t) => t.uuid === uuid), true);
  });

  it('leaves a non-tickler with a future due date in its own bucket', async () => {
    const { uuid } = await ctx.mcp.addTask({
      description: 'next item due later',
      tags: ['next'],
      due: '2099-01-01',
    });

    const dash = (await ctx.api.dashboard()).body;
    assert.equal(dash.states.next.some((t) => t.uuid === uuid), true);
  });

  it('exposes each task\'s tags so the client can filter by tag', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'tagged task', tags: ['next', 'gc-refine'] });

    const dash = (await ctx.api.dashboard()).body;
    const row = dash.states.next.find((t) => t.uuid === uuid);
    assert.ok(row, 'task should be in the next bucket');
    assert.deepEqual([...row.tags].sort(), ['gc-refine', 'next']);
  });

  // The row's waiting form prefills from this field and the menu labels itself
  // off it. Dashboard.elm decodes it with `required`, so dropping it from the
  // view model breaks the whole page, not just the one control — hence a spec on
  // the field being present (and null, not absent) even when unset.
  it('exposes waitingOn so a row can prefill its blocker', async () => {
    const blocked = await ctx.mcp.capture('dash blocked task');
    await ctx.mcp.clarify({ uuid: blocked.uuid, bucket: 'waiting', waitingOn: 'Legal' });
    const { uuid: plainUuid } = await ctx.mcp.addTask({ description: 'dash plain task', tags: ['next'] });

    const dash = (await ctx.api.dashboard()).body;

    const waitingRow = dash.states.waiting.find((t) => t.uuid === blocked.uuid);
    assert.ok(waitingRow, 'blocked task should be in the waiting bucket');
    assert.equal(waitingRow.waitingOn, 'Legal');

    const plainRow = dash.states.next.find((t) => t.uuid === plainUuid);
    assert.ok(plainRow, 'plain task should be in the next bucket');
    assert.equal('waitingOn' in plainRow, true, 'field present even when unset');
    assert.equal(plainRow.waitingOn, null);
  });

  // The flow breadcrumb is drawn from each row's own copy of the stage list, so
  // a row with no stage still carries the list (and a null stage), and a staged
  // row names its stage.
  it('carries the ordered flow stages on every row, in progress included', async () => {
    const staged = (await ctx.mcp.addTask({ description: 'dash staged', tags: ['next'] })).uuid;
    await ctx.api.setFlowStage(staged, 'refined');
    const plain = (await ctx.mcp.addTask({ description: 'dash unstaged', tags: ['next'] })).uuid;
    const started = (await ctx.mcp.addTask({ description: 'dash started', tags: ['next'] })).uuid;
    await ctx.mcp.startTask(started);

    const dash = (await ctx.api.dashboard()).body;

    const rows = [...dash.inProgress.tasks, ...Object.values(dash.states).flat()];
    rows.forEach(assertDecoratedRow);
    assert.equal(rows.find((t) => t.uuid === staged).flowStage, 'refined');
    assert.equal(rows.find((t) => t.uuid === plain).flowStage, null);
    assert.deepEqual(dash.inProgress.tasks.find((t) => t.uuid === started).flowStages, FLOW_STAGE_ORDER);
  });
});
