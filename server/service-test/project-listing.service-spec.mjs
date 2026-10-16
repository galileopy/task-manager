// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Status and review cadence live in the sidecar, which only REST reaches, so
// those cases have no MCP leg.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { addTask, seedArchivedProject } from './flows/archive-project.flow.mjs';
import { seedBucketedProjectWork, seedProject, seedReviewedProject } from './flows/project-listing.flow.mjs';

const NO_BUCKETS = { inbox: 0, next: 0, waiting: 0, someday: 0, reference: 0, tickler: 0 };

describe('the projects listing', () => {
  let ctx;
  before(async () => { ctx = await createTestContext(); });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('over MCP, counts each project\'s open tasks by bucket', async () => {
    await seedBucketedProjectWork(ctx.mcp);

    const rows = await ctx.mcp.listProjects();

    assert.deepEqual(rows, [
      { project: 'alpha', count: 5, buckets: { ...NO_BUCKETS, next: 1, someday: 2, reference: 1, tickler: 1 } },
      { project: 'alpha.sub', count: 1, buckets: { ...NO_BUCKETS, next: 1 } },
    ]);
  });

  it('over REST, carries the same counts on each project row, zero for a project with no tasks', async () => {
    await seedBucketedProjectWork(ctx.mcp);
    await seedProject(ctx, { name: 'empty' });

    const { body } = await ctx.api.getProjects();

    const byId = Object.fromEntries(body.map((p) => [p.id, [p.openTasks, p.buckets]]));
    assert.deepEqual(byId, {
      alpha: [5, { ...NO_BUCKETS, next: 1, someday: 2, reference: 1, tickler: 1 }],
      'alpha.sub': [1, { ...NO_BUCKETS, next: 1 }],
      empty: [0, NO_BUCKETS],
    });
  });

  it('over REST, flags an active project past its review cadence as review due', async () => {
    await seedProject(ctx, { name: 'unreviewed' });
    await seedReviewedProject(ctx, 'reviewed');
    await seedProject(ctx, { name: 'parked', status: 'on_hold' });

    const { body } = await ctx.api.getProjects();

    const due = Object.fromEntries(body.map((p) => [p.id, p.reviewDue]));
    assert.deepEqual(due, { parked: false, reviewed: false, unreviewed: true });
  });
});

describe('creating a project', () => {
  let ctx;
  before(async () => { ctx = await createTestContext(); });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('files its first next action, so it does not start stuck', async () => {
    const res = await ctx.api.createProject({ name: 'launch', outcome: 'it shipped', nextAction: 'draft the plan' });

    const { body: projects } = await ctx.api.getProjects();
    const tasks = await ctx.mcp.listTasks({ project: 'launch' });
    const row = projects.find((p) => p.id === 'launch');
    assert.equal(res.status, 201);
    assert.equal(res.body.nextAction.title, 'draft the plan');
    assert.equal(row.stuck, false);
    assert.deepEqual(tasks.map((t) => [t.description, t.tags]), [['draft the plan', ['next']]]);
  });

  it('keeps the status and review cadence it is created with', async () => {
    const res = await ctx.api.createProject({ name: 'later', status: 'on_hold', reviewCadenceDays: 14 });

    const { body: projects } = await ctx.api.getProjects();
    const row = projects.find((p) => p.id === 'later');
    assert.equal(res.status, 201);
    assert.deepEqual([row.status, row.reviewCadenceDays], ['on_hold', 14]);
    assert.equal(res.body.nextAction, null);
  });

  it('refuses a name with characters a project name cannot hold', async () => {
    const res = await ctx.api.createProject({ name: 'has space' });

    const { body: projects } = await ctx.api.getProjects();
    assert.equal(res.status, 400);
    assert.deepEqual(projects, []);
  });

  it('refuses a status it does not know', async () => {
    const res = await ctx.api.createProject({ name: 'odd', status: 'bogus' });

    assert.equal(res.status, 400);
  });

  it('refuses a review cadence it does not know', async () => {
    const res = await ctx.api.createProject({ name: 'odd', reviewCadenceDays: 0 });

    assert.equal(res.status, 400);
  });

  it('refuses the name of an existing project, and files none of its next action', async () => {
    await seedProject(ctx, { name: 'alpha', outcome: 'first' });

    const res = await ctx.api.createProject({ name: 'alpha', outcome: 'second', nextAction: 'should not exist' });

    const alphaTasks = await ctx.mcp.listTasks({ project: 'alpha' });
    assert.equal(res.status, 409);
    assert.deepEqual(alphaTasks, []);
  });

  it('refuses a name already held by tasks alone', async () => {
    await addTask(ctx.mcp, { description: 'loose work', project: 'beta', tags: ['next'] });

    const res = await ctx.api.createProject({ name: 'beta' });

    assert.equal(res.status, 409);
  });

  it('refuses the name of an archived project', async () => {
    await seedArchivedProject(ctx, 'gone');

    const res = await ctx.api.createProject({ name: 'gone' });

    assert.equal(res.status, 409);
  });

  it('over MCP, files its first next action', async () => {
    const created = await ctx.mcp.createProject({ project: 'launch', nextAction: 'draft the plan' });

    const tasks = await ctx.mcp.listTasks({ project: 'launch' });
    assert.equal(created.project, 'launch');
    assert.equal(created.nextAction.description, 'draft the plan');
    assert.deepEqual(tasks.map((t) => [t.description, t.tags]), [['draft the plan', ['next']]]);
  });

  it('over MCP, refuses the name of an existing project, and files none of its next action', async () => {
    await addTask(ctx.mcp, { description: 'loose work', project: 'beta', tags: ['next'] });

    const error = await ctx.mcp.createProjectExpectingError({ project: 'beta', nextAction: 'should not exist' });

    const betaTasks = await ctx.mcp.listTasks({ project: 'beta' });
    assert.equal(error.isError, true);
    assert.match(error.text, /already exists/);
    assert.deepEqual(betaTasks.map((t) => t.description), ['loose work']);
  });

  it('over MCP, refuses a name with characters a project name cannot hold', async () => {
    const error = await ctx.mcp.createProjectExpectingError({ project: 'has space' });

    assert.equal(error.isError, true);
    assert.match(error.text, /project name/);
  });
});
