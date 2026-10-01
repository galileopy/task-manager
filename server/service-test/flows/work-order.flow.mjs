// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Arrangement for the manual work order, driven through the MCP surface.

// Three +next tasks whose distinct priorities fix their urgency order A > B > C,
// so the unranked work order before any move is A, B, C. Throws if a task was
// not created, so a spec never acts on a missing anchor.
export async function addNextTasksByUrgency(mcp) {
  const add = async (description, priority) => {
    const task = await mcp.addTask({ description, priority, tags: ['next'] });
    if (!task?.uuid) throw new Error(`add_task did not create ${description}`);
    return task.uuid;
  };
  return { A: await add('A', 'H'), B: await add('B', 'M'), C: await add('C', 'L') };
}
