// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The /api/v1 surfaces backed by the sidecar (events / settings / contexts /
// projects), driven through the real app. These routes are REST-only — the
// sidecar is not in the MCP core — so there is no MCP parity leg here. They had
// no coverage before the SQLite move; this pins the wiring the routes are thin
// over.

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('sidecar-backed REST surfaces', () => {
  let ctx;
  before(async () => { ctx = await createTestContext(); });
  after(() => ctx.close());
  beforeEach(() => ctx.reset());

  it('logs an event on capture, queryable by task id', async () => {
    const { body: task } = await ctx.api.capture('buy milk');
    const { status, body } = await ctx.api.events({ task_id: task.id });
    assert.equal(status, 200);
    assert.equal(body.length, 1);
    assert.equal(body[0].type, 'created');
    assert.equal(body[0].taskId, task.id);
    assert.deepEqual(body[0].payload, { title: 'buy milk' });
  });

  it('serves default settings and patches only known thresholds', async () => {
    assert.equal((await ctx.api.getSettings()).body.inboxAgeThresholdDays, 7);

    const patched = await ctx.api.patchSettings({ inboxAgeThresholdDays: 3, bogus: 'x' });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.inboxAgeThresholdDays, 3);
    assert.equal('bogus' in patched.body, false);
    assert.equal((await ctx.api.getSettings()).body.inboxAgeThresholdDays, 3);
  });

  it('creates contexts, lists active ones, 409s a duplicate, and archives', async () => {
    const home = await ctx.api.createContext('@home');
    assert.equal(home.status, 201);
    await ctx.api.createContext('@office');

    assert.equal((await ctx.api.getContexts()).body.length, 2);
    assert.equal((await ctx.api.createContext('@home')).status, 409);

    const archived = await ctx.api.patchContext(home.body.id, { archived: true });
    assert.ok(archived.body.archivedAt);
    assert.equal((await ctx.api.getContexts()).body.length, 1, 'archived hidden by default');
    assert.equal((await ctx.api.getContexts({ include_archived: 'true' })).body.length, 2);
    assert.equal((await ctx.api.patchContext('missing', { label: 'x' })).status, 404);
  });

  it('creates, lists, and renames a project (cascading onto its tasks)', async () => {
    const created = await ctx.api.createProject({ name: 'alpha', outcome: 'ship it' });
    assert.equal(created.status, 201);
    assert.equal(created.body.outcome, 'ship it');

    // a task under the project so the rename cascade has something to move
    const { body: task } = await ctx.api.capture('do a thing');
    await ctx.api.patchTask(task.id, { status: 'next', projectId: 'alpha' });

    const renamed = await ctx.api.patchProject('alpha', { name: 'beta' });
    assert.equal(renamed.body.id, 'beta');

    const slugs = (await ctx.api.getProjects()).body.map((p) => p.id);
    assert.ok(slugs.includes('beta'));
    assert.equal(slugs.includes('alpha'), false);

    const moved = (await ctx.api.listTasks()).body.find((t) => t.id === task.id);
    assert.equal(moved.projectId, 'beta', 'task retagged to the new project name');
  });
});
