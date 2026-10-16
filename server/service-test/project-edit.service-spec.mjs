// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Editing a project: archiving one that exists only as metadata, and renaming.
//
// A project with no task lives only in the sidecar, which carries its archive;
// only REST reaches it.
//
// Taskwarrior's `project:` filter is a prefix match (`api` takes
// `api-utilities`), so a rename takes the project and its subprojects only.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { seedArchivedProject } from './flows/archive-project.flow.mjs';
import { seedArchivedMetaProject, seedPrefixedProjects, seedProject } from './flows/project-listing.flow.mjs';

describe('archiving a project that has no tasks', () => {
  let ctx;
  before(async () => { ctx = await createTestContext(); });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('takes it off the project list and onto the archived one', async () => {
    await seedProject(ctx, { name: 'parked', status: 'on_hold' });

    const res = await ctx.api.archiveProject('parked');

    const { body: live } = await ctx.api.getProjects();
    const { body: archived } = await ctx.api.getArchivedProjects();
    assert.equal(res.status, 200);
    assert.deepEqual(live.map((p) => p.id), []);
    assert.deepEqual(archived, [{ project: 'parked', count: 0 }]);
  });

  it('restores it with its status', async () => {
    await seedArchivedMetaProject(ctx, { name: 'parked', status: 'on_hold' });

    const res = await ctx.api.restoreProject('parked');

    const { body: live } = await ctx.api.getProjects();
    const { body: archived } = await ctx.api.getArchivedProjects();
    assert.equal(res.status, 200);
    assert.deepEqual(live.map((p) => [p.id, p.status]), [['parked', 'on_hold']]);
    assert.deepEqual(archived, []);
  });

  it('archives the metadata of its subprojects with it', async () => {
    await seedProject(ctx, { name: 'parked' });
    await seedProject(ctx, { name: 'parked.sub' });
    await seedProject(ctx, { name: 'parkedx' });

    await ctx.api.archiveProject('parked');

    const { body: live } = await ctx.api.getProjects();
    assert.deepEqual(live.map((p) => p.id), ['parkedx']);
  });

  it('answers not found for a project with neither tasks nor metadata', async () => {
    const res = await ctx.api.archiveProject('ghost');

    assert.equal(res.status, 404);
  });
});

describe('renaming a project', () => {
  let ctx;
  before(async () => { ctx = await createTestContext(); });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  async function listProjectOfEach() {
    const rows = await ctx.mcp.listTasks({ status: 'all' });
    return Object.fromEntries(rows.map((t) => [t.description, t.project]));
  }

  it('over REST, moves the project and its subprojects, leaving one that only shares the prefix', async () => {
    await seedPrefixedProjects(ctx);

    const res = await ctx.api.patchProject('api', { name: 'gateway' });

    const projects = await listProjectOfEach();
    assert.equal(res.status, 200);
    assert.deepEqual(projects, { 'own work': 'gateway', 'sub work': 'gateway.sub', 'neighbour work': 'api-utilities' });
  });

  it('over MCP, moves the project and its subprojects, leaving one that only shares the prefix', async () => {
    await seedPrefixedProjects(ctx);

    const result = await ctx.mcp.renameProject({ project: 'api', to: 'gateway' });

    const projects = await listProjectOfEach();
    assert.deepEqual(result, { project: 'api', to: 'gateway', tasks: 2 });
    assert.deepEqual(projects, { 'own work': 'gateway', 'sub work': 'gateway.sub', 'neighbour work': 'api-utilities' });
  });

  it('moves archived tasks too, so the project restores under its new name', async () => {
    await seedArchivedProject(ctx, 'api');

    await ctx.mcp.renameProject({ project: 'api', to: 'gateway' });

    const archived = await ctx.mcp.listProjects({ archived: true });
    assert.deepEqual(archived, [{ project: 'gateway', count: 1 }]);
  });

  it('refuses a name another project already holds, moving nothing', async () => {
    await seedPrefixedProjects(ctx);

    const error = await ctx.mcp.renameProjectExpectingError({ project: 'api', to: 'api-utilities' });

    const projects = await listProjectOfEach();
    assert.equal(error.isError, true);
    assert.match(error.text, /already exists/);
    assert.equal(projects['own work'], 'api');
  });

  it('over REST, keeps the metadata under the new name', async () => {
    await seedProject(ctx, { name: 'api', outcome: 'it serves', status: 'on_hold' });

    await ctx.api.patchProject('api', { name: 'gateway' });

    const { body: live } = await ctx.api.getProjects();
    assert.deepEqual(live.map((p) => [p.id, p.outcome, p.status]), [['gateway', 'it serves', 'on_hold']]);
  });
});
