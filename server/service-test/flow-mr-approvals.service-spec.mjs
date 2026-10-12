// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Approvals on a ticket's merge request in the flow progress, read through the
// user's own `glab`. GitLab is optional: without glab, or for an MR glab cannot
// read, the ticket keeps its MR link with no counts and the progress still answers.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { addProjectTaskWithMrs } from './flows/flow-task.flow.mjs';

const PROJECT = 'alpha';
const MR_URL = 'https://gitlab.com/acme/app/-/merge_requests/7';
const OLDER_MR_URL = 'https://gitlab.com/acme/app/-/merge_requests/6';
// Never read by another test, so the service's MR cache cannot answer for it.
const MERGED_MR_URL = 'https://gitlab.com/acme/app/-/merge_requests/9';
const UNREADABLE_MR_URL = 'https://gitlab.com/acme/app/-/merge_requests/404';
const MR_APPROVALS = { approvalsRequired: 2, approvalsLeft: 1 };
const OLDER_MR_APPROVALS = { approvalsRequired: 1, approvalsLeft: 0 };

function findEntry(progress, uuid) {
  return progress.stages.flatMap((s) => s.tasks).find((t) => t.uuid === uuid);
}

describe('merge request approvals in flow progress', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('MCP: a ticket annotated with its MR carries the approvals left and required', async () => {
    await ctx.glab.stubApprovals(MR_URL, MR_APPROVALS);
    const uuid = await addProjectTaskWithMrs(ctx.mcp, 'in review', { project: PROJECT, stage: 'in-review', mrUrls: [MR_URL] });

    const progress = await ctx.mcp.getFlowProgress({ project: PROJECT });

    assert.deepEqual(findEntry(progress, uuid).mr, { url: MR_URL, ...MR_APPROVALS });
  });

  it('REST and the board answer the same approvals as MCP', async () => {
    await ctx.glab.stubApprovals(MR_URL, MR_APPROVALS);
    await addProjectTaskWithMrs(ctx.mcp, 'in review', { project: PROJECT, stage: 'in-review', mrUrls: [MR_URL] });

    const viaMcp = await ctx.mcp.getFlowProgress({ project: PROJECT });
    const viaRest = (await ctx.api.flowProgress({ project: PROJECT })).body;
    const viaBoard = (await ctx.api.flowView({ project: PROJECT })).body.progress;

    assert.deepEqual(viaRest, viaMcp);
    assert.deepEqual(viaBoard, viaMcp);
  });

  it('the latest MR annotated is the ticket\'s MR', async () => {
    const uuid = await addProjectTaskWithMrs(ctx.mcp, 'reopened', { project: PROJECT, stage: 'dispatched', mrUrls: [OLDER_MR_URL, MR_URL] });

    const progress = await ctx.mcp.getFlowProgress({ project: PROJECT });

    assert.equal(findEntry(progress, uuid).mr.url, MR_URL);
  });

  it('a ticket with no MR annotated carries no mr', async () => {
    const uuid = await addProjectTaskWithMrs(ctx.mcp, 'no mr yet', { project: PROJECT, stage: 'dispatched', mrUrls: [] });

    const progress = await ctx.mcp.getFlowProgress({ project: PROJECT });

    assert.equal(findEntry(progress, uuid).mr, undefined);
  });

  it('an MR glab cannot read keeps its link and carries no counts', async () => {
    const uuid = await addProjectTaskWithMrs(ctx.mcp, 'unreadable', { project: PROJECT, stage: 'in-review', mrUrls: [UNREADABLE_MR_URL] });

    const progress = await ctx.mcp.getFlowProgress({ project: PROJECT });

    assert.deepEqual(findEntry(progress, uuid).mr, { url: UNREADABLE_MR_URL });
  });

  it('a merged ticket keeps its MR link and GitLab is not asked about it', async () => {
    await ctx.glab.stubApprovals(MERGED_MR_URL, MR_APPROVALS);
    const uuid = await addProjectTaskWithMrs(ctx.mcp, 'shipped', { project: PROJECT, stage: 'merged', mrUrls: [MERGED_MR_URL] });
    const callsBefore = await ctx.glab.countCalls();

    const progress = await ctx.mcp.getFlowProgress({ project: PROJECT });
    const callsAfter = await ctx.glab.countCalls();

    assert.deepEqual(findEntry(progress, uuid).mr, { url: MERGED_MR_URL });
    assert.equal(callsAfter, callsBefore);
  });

  it('reads close together reach GitLab once per MR', async () => {
    await ctx.glab.stubApprovals(OLDER_MR_URL, OLDER_MR_APPROVALS);
    await addProjectTaskWithMrs(ctx.mcp, 'first', { project: PROJECT, stage: 'in-review', mrUrls: [OLDER_MR_URL] });
    await addProjectTaskWithMrs(ctx.mcp, 'second', { project: PROJECT, stage: 'in-review', mrUrls: [OLDER_MR_URL] });
    await ctx.mcp.getFlowProgress({ project: PROJECT });
    const callsAfterFirstRead = await ctx.glab.countCalls();

    await ctx.api.flowProgress({ project: PROJECT });
    const callsAfterSecondRead = await ctx.glab.countCalls();

    assert.equal(callsAfterSecondRead, callsAfterFirstRead);
  });

  it('an open task with no stage is not looked up', async () => {
    await ctx.glab.stubApprovals(MR_URL, MR_APPROVALS);
    await addProjectTaskWithMrs(ctx.mcp, 'unstaged', { project: PROJECT, mrUrls: [MR_URL] });

    const progress = await ctx.mcp.getFlowProgress({ project: PROJECT });

    assert.equal(progress.unstaged[0].mr, undefined);
  });
});

describe('merge request approvals without glab', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext({ withoutGlab: true });
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('MCP: the ticket keeps its MR link and the progress still answers', async () => {
    const uuid = await addProjectTaskWithMrs(ctx.mcp, 'in review', { project: PROJECT, stage: 'in-review', mrUrls: [MR_URL] });

    const progress = await ctx.mcp.getFlowProgress({ project: PROJECT });

    assert.deepEqual(findEntry(progress, uuid).mr, { url: MR_URL });
  });

  it('REST: the board still answers 200 with the link', async () => {
    const uuid = await addProjectTaskWithMrs(ctx.mcp, 'in review', { project: PROJECT, stage: 'in-review', mrUrls: [MR_URL] });

    const res = await ctx.api.flowView({ project: PROJECT });

    assert.equal(res.status, 200);
    assert.deepEqual(findEntry(res.body.progress, uuid).mr, { url: MR_URL });
  });
});
