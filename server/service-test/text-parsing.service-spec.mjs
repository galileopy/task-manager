// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Free text that LOOKS like Taskwarrior syntax must stay text.
//
// Reported as "CLI annotate parses attr:value tokens in annotation text": a sweep
// on 2026-07-27 turned a task's tags from [in] into two tags built from sentence
// fragments, and the fragments vanished from the annotation.
//
// Probing the CLI on a throwaway store showed the trigger is NOT attr:value text
// as such — it is the note arriving as SEPARATE argv elements, which happens when
// shell quoting fails (the note that broke it contained nested double quotes, so a
// double-quoted string terminated early and the rest split into bare words). Any
// resulting word shaped `tags:next,someday` is then lexed as an attribute: applied
// to the task and removed from the text.
//
// TaskService uses execFile with the text as ONE argv element and no shell, so it
// should be immune. "Should" is why these exist: the immunity is a property of how
// the service invokes the binary, and nothing pinned it. A future change to a
// shell-based exec, or to splitting text across args, breaks these tests instead of
// silently corrupting tasks.
//
// Covered here: real attribute names (project/due/priority — the dangerous ones,
// since an unrecognized name like `repo:` is inert either way), on the annotate,
// capture and denotate paths, over both transports.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { descriptionsOf } from './annotations.mjs';

describe('taskwarrior syntax inside free text', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  // --- annotations ----------------------------------------------------------

  it('keeps a note that is exactly a project: token as text, without setting the project', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'project token note' });

    const annotated = await ctx.mcp.annotateTask(uuid, 'project:sensorchat');
    assert.deepEqual(descriptionsOf(annotated), ['project:sensorchat']);
    assert.equal(annotated.project ?? null, null, 'the project must not have been set');
  });

  it('keeps a note that is exactly a due: token as text, without setting the due date', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'due token note' });

    const annotated = await ctx.mcp.annotateTask(uuid, 'due:friday');
    assert.deepEqual(descriptionsOf(annotated), ['due:friday']);
    assert.equal(annotated.due ?? null, null, 'the due date must not have been set');
  });

  it('keeps a note that is exactly a priority: token as text, without setting the priority', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'priority token note' });

    const annotated = await ctx.mcp.annotateTask(uuid, 'priority:H');
    assert.deepEqual(descriptionsOf(annotated), ['priority:H']);
    assert.equal(annotated.priority ?? null, null, 'the priority must not have been set');
  });

  // The reported corruption, reproduced as the service would receive it.
  it('keeps a mid-sentence tags: token as text, leaving the tag set alone', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'tags token note', tags: ['in'] });

    const note = 'had to use tags:next,someday here to fix it';
    const annotated = await ctx.mcp.annotateTask(uuid, note);
    assert.deepEqual(descriptionsOf(annotated), [note], 'no fragment may be eaten');
    assert.deepEqual([...annotated.tags].sort(), ['in'], 'tags must be untouched');
  });

  it('keeps a note the repo convention uses verbatim', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'repo convention note' });

    const annotated = await ctx.mcp.annotateTask(uuid, 'repo:api-utilities');
    assert.deepEqual(descriptionsOf(annotated), ['repo:api-utilities']);
  });

  it('keeps a note beginning with a dash as text', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'dash note', tags: ['in'] });

    const annotated = await ctx.mcp.annotateTask(uuid, '-in was removed by mistake');
    assert.deepEqual(descriptionsOf(annotated), ['-in was removed by mistake']);
    assert.deepEqual([...annotated.tags].sort(), ['in'], 'the tag must not be stripped');
  });

  it('annotates through the REST transport without parsing the text', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'rest token note' });

    const res = await ctx.api.annotate(uuid, 'project:sensorchat');
    assert.equal(res.status, 200);
    // The /api/v1 record carries no TW annotations, so re-read them.
    const [tw] = await ctx.mcp.listTasks({ search: 'rest token note', status: 'all' });
    assert.deepEqual(descriptionsOf(tw), ['project:sensorchat']);
    assert.equal(tw.project ?? null, null);
  });

  // --- capture / add --------------------------------------------------------

  it('keeps attr:value text inside a captured description, without setting the attribute', async () => {
    const description = 'fix the project:sensorchat timeout bug';

    const task = await ctx.mcp.capture(description);
    assert.equal(task.description, description, 'no fragment may be eaten');
    assert.equal(task.project ?? null, null, 'the project must not have been set');
    assert.deepEqual([...task.tags].sort(), ['in'], 'capture sets only +in');
  });

  it('keeps a captured description that is exactly an attr:value token', async () => {
    const task = await ctx.mcp.capture('project:sensorchat');
    assert.equal(task.description, 'project:sensorchat', 'the whole description is the token');
    assert.equal(task.project ?? null, null, 'the project must not have been set');
  });

  it('keeps attr:value text in a description while still honouring a real project argument', async () => {
    const description = 'fix the project:sensorchat timeout bug';

    const task = await ctx.mcp.addTask({ description, project: 'tasks-app', tags: ['in'] });
    assert.equal(task.description, description);
    assert.equal(task.project, 'tasks-app', 'the explicit argument still applies');
  });

  // --- denotate -------------------------------------------------------------

  it('removes an annotation whose text is exactly an attr:value token', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'denotate a token note' });
    await ctx.mcp.annotateTask(uuid, 'project:sensorchat');
    await ctx.mcp.annotateTask(uuid, 'keep me');

    const modified = await ctx.mcp.denotateTask({ uuid, note: 'project:sensorchat' });
    assert.deepEqual(descriptionsOf(modified), ['keep me']);
    assert.equal(modified.project ?? null, null);
  });
});
