// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

const LIST_STATUS = z.enum(['pending', 'completed', 'all']);
const NEEDS_COMPLETED = `Needs status "${LIST_STATUS.enum.completed}".`;

// Exported so preview_bulk_modify filters with the same params, described the
// same way.
export const LIST_TASKS_SCHEMA = z.object({
  status: LIST_STATUS
    .default(LIST_STATUS.enum.pending)
    .describe('Task status to filter by.'),
  project: z.string().optional().describe('Restrict to this project name.'),
  tag: z.string().optional().describe('Restrict to tasks with this tag (no leading +).'),
  search: z
    .union([z.string(), z.array(z.string()).min(1)])
    .optional()
    .describe('Case-insensitive substring match against description and annotations; an array keeps a task matching any term.'),
  active: z
    .boolean()
    .optional()
    .describe('Only started tasks, whatever bucket they sit in.'),
  completedAfter: z
    .string()
    .optional()
    .describe(`Completed strictly after this ISO date or local date-time. ${NEEDS_COMPLETED}`),
  completedBefore: z
    .string()
    .optional()
    .describe(`Completed strictly before this ISO date or local date-time. ${NEEDS_COMPLETED}`),
  gtdparent: z
    .string()
    .optional()
    .describe('Restrict to children of this parent task (its uuid or a leading prefix).'),
  fields: z
    .array(z.string())
    .optional()
    .describe('Return only these fields per task (uuid always kept). Compact output.'),
  limit: z
    .number()
    .int()
    .positive()
    .max(200)
    .optional()
    .describe('Maximum number of tasks to return (ranked by urgency desc).'),
  offset: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe('Skip this many ranked tasks before limit (pagination).'),
});

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ListTasksTool {
  name = 'list_tasks';

  description = `
List Taskwarrior tasks, optionally filtered by status, project, tag, parent task, started, completion date, or a text search.

Parameters:
  - status: One of "pending", "completed", or "all". Defaults to "pending".
  - project: Restrict to a single project name (exact match).
  - tag: Restrict to tasks carrying this tag (without the leading "+").
  - search: Case-insensitive substring; keeps tasks whose description OR any annotation matches. Use this to find a task instead of dumping the whole list. An array of terms keeps a task matching any of them (e.g. several ticket keys at once).
  - active: true keeps only started tasks, in any bucket (a started task outside "next" included).
  - completedAfter / completedBefore: A completion window, each bound exclusive: an ISO date ("2026-10-13") or local date-time ("2026-10-13T09:00"). Requires status "${LIST_STATUS.enum.completed}" — Taskwarrior stamps a deleted task's end too, so the window never mixes deletions in. Yesterday's closes: completedAfter = yesterday's date, completedBefore = today's.
  - gtdparent: Restrict to children of this parent task — its uuid (or a leading prefix), as set by modify_task's gtdparent.
  - fields: Array of field names to return per task (compact output, e.g. ["description","project","status"]). uuid is always included. Use to avoid exceeding the token cap on broad listings.
  - limit: Maximum number of tasks to return. Results are ranked by urgency (desc), so a limit takes the most-urgent tasks.
  - offset: Skip this many ranked tasks before applying limit (pagination) — so a capped list can page rather than silently drop tasks below the cutoff.

Returns:
  - JSON array of task objects (each includes uuid, description, project, tags, status, urgency), or compact objects when "fields" is given.
  `.trim();

  inputSchema = LIST_TASKS_SCHEMA;

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute(input) {
    const rows = await this.tasks.list(input);
    return present(stripId(rows));
  }
}
