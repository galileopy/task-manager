// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Arrangement for the list_tasks daily-review filters, driven through the MCP
// surface. Each helper throws if a step did not take, so a spec never acts on
// a missing task.

async function addNextTask(mcp, description) {
  const task = await mcp.addTask({ description, tags: ['next'] });
  if (!task?.uuid) throw new Error(`add_task did not create ${description}`);
  return task.uuid;
}

// The store has no API for backdating a close, so `end` is set on the CLI.
async function backdateEnd(seed, uuid, endIso) {
  await seed([uuid, 'modify', `end:${endIso}`]);
}

export async function addTaskCompletedOn({ mcp, seed }, description, endIso) {
  const uuid = await addNextTask(mcp, description);
  const completed = await mcp.completeTask(uuid);
  if (completed?.status !== 'completed') throw new Error(`complete_task did not complete ${description}`);
  await backdateEnd(seed, uuid, endIso);
  return uuid;
}

export async function addTaskDeletedOn({ mcp, seed }, description, endIso) {
  const uuid = await addNextTask(mcp, description);
  const deleted = await mcp.deleteTask(uuid);
  if (deleted?.status !== 'deleted') throw new Error(`delete_task did not delete ${description}`);
  await backdateEnd(seed, uuid, endIso);
  return uuid;
}

export async function addTasksCompletedAroundADay(ctx) {
  await addTaskCompletedOn(ctx, 'closed the day before', '2026-10-11T12:00:00');
  const inside = await addTaskCompletedOn(ctx, 'closed on the day', '2026-10-12T09:30:00');
  await addTaskCompletedOn(ctx, 'closed the day after', '2026-10-13T08:00:00');
  return inside;
}

export async function startTasksInTwoBuckets({ mcp, seed }) {
  const next = await addNextTask(mcp, 'started next');
  const started = await mcp.startTask(next);
  if (!started?.start) throw new Error('start_task did not start the +next task');
  // start_task would promote an inbox task to +next, so start it on the CLI.
  const inbox = await mcp.capture('started from the inbox');
  if (!inbox?.uuid) throw new Error('capture_task did not create the inbox task');
  await seed([inbox.uuid, 'start']);
  await addNextTask(mcp, 'not started');
  return [next, inbox.uuid];
}

export async function addTicketTasks({ mcp }) {
  const byTitle = await addNextTask(mcp, 'SA-3480 grant a role');
  const byAnnotation = await addNextTask(mcp, 'plain title');
  const annotated = await mcp.annotateTask(byAnnotation, 'MR !1312 opened');
  if (!annotated?.annotations?.some((a) => a.description === 'MR !1312 opened')) {
    throw new Error('annotate_task did not annotate the plain-title task');
  }
  await addNextTask(mcp, 'SA-9999 unrelated');
  return [byTitle, byAnnotation];
}
