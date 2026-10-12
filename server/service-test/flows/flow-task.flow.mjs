// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Arrangement for flow-stage specs, driven through the MCP surface.

// A bare +in task, the unstaged starting point a flow stage moves from. Throws
// if the capture did not create it, so a spec never acts on a missing task.
export async function captureInboxTask(mcp, description) {
  const task = await mcp.capture(description);
  if (!task?.uuid) throw new Error(`capture_task did not create ${description}`);
  return task.uuid;
}

// An inbox task already moved to `stage`. Throws if the stage did not take, so
// a spec acting on the staged task starts from that stage by construction.
export async function captureStagedTask(mcp, description, stage) {
  const uuid = await captureInboxTask(mcp, description);
  const staged = await mcp.setFlowstage({ uuid, stage });
  if (staged?.flowstage !== stage) throw new Error(`set_flowstage did not stage ${description} at ${stage}`);
  return uuid;
}

export async function addProjectTask(mcp, description, { project, tags = ['next'] }) {
  const task = await mcp.addTask({ description, tags, project });
  if (!task?.uuid) throw new Error(`add_task did not create ${description}`);
  return task.uuid;
}

export async function addStagedProjectTask(mcp, description, stage, placement) {
  const uuid = await addProjectTask(mcp, description, placement);
  const staged = await mcp.setFlowstage({ uuid, stage });
  if (staged?.flowstage !== stage) throw new Error(`set_flowstage did not stage ${description} at ${stage}`);
  return uuid;
}

// A project task annotated with each of `mrUrls` in order, so the last is its
// MR; staged at `stage` when given. Throws if an annotation did not take.
export async function addProjectTaskWithMrs(mcp, description, { stage, mrUrls, ...placement }) {
  const uuid = stage
    ? await addStagedProjectTask(mcp, description, stage, placement)
    : await addProjectTask(mcp, description, placement);
  for (const url of mrUrls) {
    const annotated = await mcp.annotateTask(uuid, url);
    if (!annotated?.annotations?.some((a) => a.description === url)) {
      throw new Error(`annotate_task did not annotate ${description} with ${url}`);
    }
  }
  return uuid;
}

// The tasks after the tickler are seeded so progress has to exclude them; only
// the returned uuids are expected to count.
export async function seedFlowProgressProject(mcp, project) {
  const stage = (description, flowstage, placement = { project }) =>
    addStagedProjectTask(mcp, description, flowstage, placement);
  const add = (description, placement = { project }) => addProjectTask(mcp, description, placement);

  const second = await stage('[2/3] second', 'queued');
  const first = await stage('[1/3] first', 'queued');
  const dispatched = await stage('dispatched one', 'dispatched');
  const merged = await stage('merged one', 'merged');
  const sub = await stage('subproject one', 'refined', { project: `${project}.web` });
  const unstaged = await add('[3/3] never staged');
  const asleep = await add('asleep, never staged');
  await mcp.setTickler(asleep, '2099-01-01');

  await add('the card', { project, tags: ['reference'] });
  await mcp.completeTask(await add('done outside the flow'));
  await mcp.deleteTask(await stage('dropped', 'queued'));
  await stage('elsewhere', 'queued', { project: 'beta' });

  return {
    byStage: { queued: [first, second], refined: [sub], dispatched: [dispatched], merged: [merged] },
    unstaged: [unstaged, asleep],
  };
}
