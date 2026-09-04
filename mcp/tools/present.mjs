// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Present Taskwarrior export objects to MCP clients without the integer `id`.
// That id is positional — it shifts as tasks complete/delete — so tasks are
// referenced by uuid only (see the repo's "UUIDs, not IDs" rule). Stripping it
// here keeps it out of every tool's output. Handles a single task, an array of
// tasks, or null/non-objects (passed through unchanged).
export function stripId(value) {
  if (Array.isArray(value)) return value.map(stripId);
  if (value && typeof value === 'object' && 'id' in value) {
    const { id: _id, ...rest } = value;
    return rest;
  }
  return value;
}

// The MCP result envelope every tool answers with: one text block holding the
// payload as pretty JSON.
export function present(payload) {
  return { content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] };
}
