// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ListTasksTool {
  name = 'list_tasks';

  description = `
List Taskwarrior tasks, optionally filtered by status, project, tag, or a text search.

Parameters:
  - status: One of "pending", "completed", or "all". Defaults to "pending".
  - project: Restrict to a single project name (exact match).
  - tag: Restrict to tasks carrying this tag (without the leading "+").
  - search: Case-insensitive substring; keeps tasks whose description OR any annotation matches. Use this to find a task instead of dumping the whole list.
  - fields: Array of field names to return per task (compact output, e.g. ["description","project","status"]). uuid is always included. Use to avoid exceeding the token cap on broad listings.
  - limit: Maximum number of tasks to return. Results are ranked by urgency (desc), so a limit takes the most-urgent tasks.
  - offset: Skip this many ranked tasks before applying limit (pagination) — so a capped list can page rather than silently drop tasks below the cutoff.

Returns:
  - JSON array of task objects (each includes uuid, description, project, tags, status, urgency), or compact objects when "fields" is given.
  `.trim();

  inputSchema = z.object({
    status: z
      .enum(['pending', 'completed', 'all'])
      .default('pending')
      .describe('Task status to filter by.'),
    project: z.string().optional().describe('Restrict to this project name.'),
    tag: z.string().optional().describe('Restrict to tasks with this tag (no leading +).'),
    search: z
      .string()
      .optional()
      .describe('Case-insensitive substring match against description and annotations.'),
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

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute(input) {
    const rows = await this.tasks.list(input);
    return present(stripId(rows));
  }
}
