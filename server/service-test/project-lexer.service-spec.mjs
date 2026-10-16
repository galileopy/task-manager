// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Project names the Taskwarrior lexer misreads. Probed on 3.4.2, 2026-10-16:
//
// A `project:` value whose leading identifier is a column name — a built-in or
// a UDA — is evaluated as a DOM expression, not stored as text. The reference
// is substituted and the operator applied: `project:project-x` stores "-x" on a
// task with no project, `project:status-x` stores "pending-x", and
// `project:entry-x` fails with "Cannot subtract strings" (PATCH → 500). Quoting
// the value, `rc.dom=off` and `--` change nothing; `description:` and string
// UDAs are literal, so this is `project` alone. `x-project` and `project_x` are
// literal too — only the leading identifier counts. Filters are unaffected:
// `project:project-x` matches literally.
//
// So the service writes such a value through `task import`, which stores the
// JSON as given.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

const SUBSTITUTED = 'project-with-long-name-x';
const ERRORS = 'project-with-a-long-name-123';

describe('project names the Taskwarrior lexer misreads', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const loadTask = async (uuid) => (await ctx.mcp.getTask({ uuid }))[0];

  it('add_task stores an attribute-led project as given', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'add risky', project: SUBSTITUTED, tags: ['next'] });

    const task = await loadTask(uuid);
    assert.equal(task.project, SUBSTITUTED);
    assert.deepEqual(task.tags, ['next']);
  });

  it('add_task stores a project whose evaluation would error', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'add erroring', project: ERRORS });

    const task = await loadTask(uuid);
    assert.equal(task.project, ERRORS);
  });

  it('modify_task stores an attribute-led project alongside the other changes', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'modify risky', tags: ['in'] });

    await ctx.mcp.modifyTask({ uuid, project: 'status-x', tags: ['next'], priority: 'H' });

    const task = await loadTask(uuid);
    assert.equal(task.project, 'status-x');
    assert.deepEqual(task.tags, ['next']);
    assert.equal(task.priority, 'H');
  });

  it('modify_task stores a project that IS an attribute name, not its value', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'modify bare', project: 'old' });

    await ctx.mcp.modifyTask({ uuid, project: 'description' });

    const task = await loadTask(uuid);
    assert.equal(task.project, 'description');
  });

  it('REST PATCH projectId stores a project whose evaluation would error', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'patch erroring', tags: ['next'] });

    const res = await ctx.api.patchTask(uuid, { projectId: ERRORS });

    const task = await loadTask(uuid);
    assert.equal(res.status, 200);
    assert.equal(task.project, ERRORS);
  });

  it('REST clarify files into an attribute-led project', async () => {
    const { uuid } = await ctx.mcp.capture('clarify risky');

    const res = await ctx.api.clarify({ uuid, bucket: 'next', project: SUBSTITUTED });

    const task = await loadTask(uuid);
    assert.equal(res.status, 200);
    assert.equal(task.project, SUBSTITUTED);
    assert.deepEqual(task.tags, ['next']);
  });

  it('list_tasks finds a task by its attribute-led project', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'listed risky', project: SUBSTITUTED });

    const rows = await ctx.mcp.listTasks({ project: SUBSTITUTED });

    assert.deepEqual(rows.map((t) => t.uuid), [uuid]);
  });
});
