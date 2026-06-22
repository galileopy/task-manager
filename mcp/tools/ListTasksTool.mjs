import { z } from 'zod';
import { stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ListTasksTool {
  name = 'list_tasks';

  description = `
List Taskwarrior tasks, optionally filtered by status, project, or tag.

Parameters:
  - status: One of "pending", "completed", or "all". Defaults to "pending".
  - project: Restrict to a single project name (exact match).
  - tag: Restrict to tasks carrying this tag (without the leading "+").
  - limit: Maximum number of tasks to return.

Returns:
  - JSON array of task objects (each includes uuid, description, project, tags, status, urgency).
  `.trim();

  inputSchema = z.object({
    status: z
      .enum(['pending', 'completed', 'all'])
      .default('pending')
      .describe('Task status to filter by.'),
    project: z.string().optional().describe('Restrict to this project name.'),
    tag: z.string().optional().describe('Restrict to tasks with this tag (no leading +).'),
    limit: z
      .number()
      .int()
      .positive()
      .max(200)
      .optional()
      .describe('Maximum number of tasks to return.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute(input) {
    const rows = await this.tasks.list(input);
    return { content: [{ type: 'text', text: JSON.stringify(stripId(rows), null, 2) }] };
  }
}
