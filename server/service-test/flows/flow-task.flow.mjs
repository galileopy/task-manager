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
