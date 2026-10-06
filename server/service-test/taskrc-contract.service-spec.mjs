// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The .taskrc contract — the block of Taskwarrior config this app owns, and
// what happens when a store does not carry it.
//
// The defect this pins: the app's snippet declared only the seven UDAs, while
// the urgency coefficients lived ONLY in the gtd plugin's snippet — even though
// TaskService.list() ranks by urgency to decide what `limit` keeps, and the
// dashboard sorts by it.
//
// Specifically the DEMOTIONS were missing. Taskwarrior ships
// `urgency.user.tag.next.coefficient=15.0` and the priority coefficients as
// built-in defaults, so `+next` was promoted anyway; but nothing demotes `in`,
// `waiting` or `someday`, and `urgency.tags.coefficient=1.0` then PROMOTES them
// by +1 for carrying a tag at all. Plugin-less, a parked task therefore outranked
// a plain one and the three parked buckets were indistinguishable from each
// other — a capped or urgency-sorted list surfaced exactly what it should bury,
// with no error to show for it.
//
// So the app now ships the coefficients it depends on, and reports the
// contract's version and source on both transports so a mismatch is detectable
// rather than silent.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { CONTRACT_VERSION, SOURCE } from '../../mcp/contract.mjs';
import { createTestContext } from './test-context.mjs';

describe('taskrc contract status', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('reports a store built from the app block as satisfied, at the current version', async () => {
    const status = await ctx.mcp.storeContract();

    assert.equal(status.satisfied, true);
    assert.deepEqual(status.missing, []);
    assert.deepEqual(status.mismatched, []);
    assert.equal(status.source, SOURCE.APP);
    assert.equal(status.installedVersion, CONTRACT_VERSION);
    assert.equal(status.expectedVersion, CONTRACT_VERSION);
  });

  it('REST GET /api/v1/contract reports the same status', async () => {
    const res = await ctx.api.contract();

    assert.equal(res.status, 200);
    assert.equal(res.body.satisfied, true);
    assert.equal(res.body.source, SOURCE.APP);
    assert.equal(res.body.installedVersion, CONTRACT_VERSION);
    assert.deepEqual(res.body.missing, []);
    assert.deepEqual(res.body.mismatched, []);
  });

  // The contract names the keys, so the status must too — a caller fixing a
  // store needs to know WHICH keys are absent, not just that something is.
  it('names the urgency coefficients and the UDAs among the contract keys', async () => {
    const status = await ctx.mcp.storeContract();

    for (const key of [
      'uda.gtdparent.type',
      'uda.context.type',
      'urgency.user.tag.next.coefficient',
      'urgency.user.tag.someday.coefficient',
    ]) {
      assert.ok(status.keys.includes(key), `contract should cover ${key}`);
    }
  });

  // The bug itself. Asserted on the urgency numbers, not on the returned order:
  // without the coefficients a parked task and a plain one differ by 0.8, so an
  // order assertion could pass on a tiebreak while the ranking is still wrong.
  const urgencyByDescription = async () => {
    const rows = await ctx.mcp.listTasks({ fields: ['description', 'urgency'] });
    return Object.fromEntries(rows.map((t) => [t.description, t.urgency]));
  };

  it('demotes a parked task below a plain one instead of promoting it for having a tag', async () => {
    await ctx.mcp.addTask({ description: 'park this', tags: ['someday'] });
    await ctx.mcp.addTask({ description: 'plain thing' });

    const urgency = await urgencyByDescription();

    assert.ok(
      urgency['park this'] < urgency['plain thing'],
      `someday ${urgency['park this']} must rank below untagged ${urgency['plain thing']}`,
    );
  });

  it('separates the parked buckets — waiting sits above someday and the inbox', async () => {
    await ctx.mcp.addTask({ description: 'blocked thing', tags: ['waiting'] });
    await ctx.mcp.addTask({ description: 'park this', tags: ['someday'] });
    await ctx.mcp.capture('unclarified thing');

    const urgency = await urgencyByDescription();

    assert.ok(urgency['blocked thing'] > urgency['park this'], 'waiting above someday');
    assert.ok(urgency['blocked thing'] > urgency['unclarified thing'], 'waiting above inbox');
  });

  it('takes the next action, not the parked one, when a limit has to choose', async () => {
    await ctx.mcp.capture('unclarified thing');
    await ctx.mcp.addTask({ description: 'clarified thing', tags: ['next'] });

    const [top] = await ctx.mcp.listTasks({ limit: 1 });

    assert.equal(top.description, 'clarified thing');
  });
});
