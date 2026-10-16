// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Archiving a project puts all of its open work out of sight at once, and
// restoring it brings each task back to the bucket it was in.
//
// The marker lives in the store (`+archived`), not in the app, so the plain
// `task` CLI and the plugin's reports can hide the same set.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { RecurringSeriesReader } from './recurring-series.reader.mjs';
import { addTask, seedProjectWork, seedSeries, seedSeriesArchivedDaysAgo } from './flows/archive-project.flow.mjs';

const PROJECT = 'noise';

describe('archiving a project', () => {
  let ctx;
  let series;
  before(async () => {
    ctx = await createTestContext();
    series = new RecurringSeriesReader(ctx.seed);
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const loadTask = async (uuid) => (await ctx.mcp.getTask({ uuid }))[0];
  const listUuids = (rows) => rows.map((t) => t.uuid).sort();

  describe('over MCP', () => {
    it('hides every open task of the project and its subprojects, and only those', async () => {
      const work = await seedProjectWork(ctx, PROJECT);
      const prefixed = await addTask(ctx.mcp, { description: 'same prefix', project: `${PROJECT}x`, tags: ['someday'] });
      const other = await addTask(ctx.mcp, { description: 'elsewhere', project: 'focus', tags: ['next'] });

      const result = await ctx.mcp.archiveProject({ project: PROJECT });

      const listed = await ctx.mcp.listTasks({});
      const inbox = await ctx.mcp.listInbox();
      const tickler = await ctx.mcp.listTickler();
      const archived = await ctx.mcp.listTasks({ tag: 'archived', status: 'all' });
      assert.deepEqual(result, { project: PROJECT, tasks: 4, series: 0 });
      assert.deepEqual(listUuids(listed), listUuids([prefixed, other]));
      assert.deepEqual(inbox, []);
      assert.deepEqual(tickler, []);
      assert.deepEqual(listUuids(archived), listUuids(Object.values(work)));
    });

    it('still answers a task addressed by uuid, marked archived', async () => {
      const { someday } = await seedProjectWork(ctx, PROJECT);

      await ctx.mcp.archiveProject({ project: PROJECT });

      const task = await loadTask(someday.uuid);
      assert.deepEqual([...task.tags].sort(), ['archived', 'someday']);
    });

    it('restores each task to the bucket and tags it had', async () => {
      const work = await seedProjectWork(ctx, PROJECT);
      const before = await Promise.all(Object.values(work).map((t) => loadTask(t.uuid)));
      await ctx.mcp.archiveProject({ project: PROJECT });

      const result = await ctx.mcp.restoreProject({ project: PROJECT });

      const after = await Promise.all(Object.values(work).map((t) => loadTask(t.uuid)));
      const inbox = await ctx.mcp.listInbox();
      const tickler = await ctx.mcp.listTickler();
      assert.deepEqual(result, { project: PROJECT, tasks: 4, series: 0 });
      assert.deepEqual(after.map((t) => [t.status, t.tags, t.wait]), before.map((t) => [t.status, t.tags, t.wait]));
      assert.equal(inbox.length, 1);
      assert.equal(tickler.length, 1);
    });

    it('stops a started task it archives', async () => {
      const { next } = await seedProjectWork(ctx, PROJECT);
      await ctx.mcp.startTask(next.uuid);

      await ctx.mcp.archiveProject({ project: PROJECT });

      const task = await loadTask(next.uuid);
      assert.equal(task.start ?? null, null);
    });

    it('lists an archived project apart from the live ones', async () => {
      await seedProjectWork(ctx, PROJECT);
      await addTask(ctx.mcp, { description: 'elsewhere', project: 'focus', tags: ['next'] });

      await ctx.mcp.archiveProject({ project: PROJECT });

      const live = await ctx.mcp.listProjects();
      const archived = await ctx.mcp.listProjects({ archived: true });
      assert.deepEqual(live.map((p) => p.project), ['focus']);
      assert.deepEqual(archived, [{ project: PROJECT, count: 3 }, { project: `${PROJECT}.sub`, count: 1 }]);
    });

    it('stops a recurring series, archiving the occurrences it already made', async () => {
      // Arrange
      const template = await seedSeries(ctx, PROJECT);

      // Act
      const result = await ctx.mcp.archiveProject({ project: PROJECT });

      // Assert
      await ctx.seed(['list']);
      const instances = await series.loadInstances(template.uuid);
      const listed = await ctx.mcp.listTasks({});
      const [stopped] = await series.loadTemplates();
      assert.equal(result.series, 1);
      assert.equal(result.tasks, instances.length);
      assert.deepEqual(listed, []);
      assert.ok(stopped.tags.includes('archived'));
      assert.ok(parseTw(stopped.until) <= new Date(), 'a past until is what stops generation');
    });

    it('resumes a series on restore without the occurrences it missed', async () => {
      // Arrange
      const template = await seedSeriesArchivedDaysAgo(ctx, PROJECT);

      // Act
      const result = await ctx.mcp.restoreProject({ project: PROJECT });

      // Assert
      const instances = await series.loadInstances(template.uuid);
      const [resumed] = await series.loadTemplates();
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      assert.equal(result.series, 1);
      assert.ok(instances.length >= 1, 'the current occurrence is generated');
      for (const t of instances) assert.ok(parseTw(t.due) >= startOfToday, `missed occurrence ${t.due} kept`);
      assert.equal(resumed.until ?? null, null);
      assert.ok(!(resumed.tags || []).includes('archived'));
    });

    it('gives a resumed series back its own end date', async () => {
      const original = await seedSeries(ctx, PROJECT, ['until:2099-06-01']);
      await ctx.mcp.archiveProject({ project: PROJECT });

      await ctx.mcp.restoreProject({ project: PROJECT });

      const [resumed] = await series.loadTemplates();
      assert.equal(resumed.until, original.until);
      assert.deepEqual(resumed.annotations ?? [], []);
    });
  });

  describe('over REST', () => {
    it('archives: the dashboard and the project list leave it out, the archived list holds it', async () => {
      // Arrange
      const { someday } = await seedProjectWork(ctx, PROJECT);
      await addTask(ctx.mcp, { description: 'elsewhere', project: 'focus', tags: ['next'] });

      // Act
      const res = await ctx.api.archiveProject(PROJECT);

      // Assert
      const { body: dashboard } = await ctx.api.dashboard();
      const { body: projects } = await ctx.api.getProjects();
      const { body: archived } = await ctx.api.getArchivedProjects();
      const visible = Object.values(dashboard.states).flat().map((t) => t.uuid);
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { project: PROJECT, tasks: 4, series: 0 });
      assert.ok(!visible.includes(someday.uuid));
      assert.equal(dashboard.counts.someday, 0);
      assert.deepEqual(projects.map((p) => p.id), ['focus']);
      assert.deepEqual(archived, [{ project: PROJECT, count: 3 }, { project: `${PROJECT}.sub`, count: 1 }]);
    });

    it('restores: each task is back in its bucket on the dashboard', async () => {
      const { someday } = await seedProjectWork(ctx, PROJECT);
      await ctx.api.archiveProject(PROJECT);

      const res = await ctx.api.restoreProject(PROJECT);

      const { body: dashboard } = await ctx.api.dashboard();
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { project: PROJECT, tasks: 4, series: 0 });
      assert.ok(dashboard.states.someday.some((t) => t.uuid === someday.uuid));
    });
  });
});

function parseTw(stamp) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(stamp);
  return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`);
}
