import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { TaskService } from '../../task/task.service';

export class ListTasksTool implements IServerTool {
  name = 'list_tasks';

  description = `
List tasks, optionally filtered. Excludes nothing by default beyond the filters.

Parameters:
  - status: Optional lifecycle status to filter by.
  - context: Optional context label to filter by.
  - project_id: Optional project id to filter by.
  - due_before: Optional ISO-8601 timestamp; returns tasks due before it.
  - tags: Optional list of tags; a task must carry all of them.

Returns:
  - Array of matching tasks (newest first).
`.trim();

  inputSchema = z.object({
    status: z.enum(['inbox', 'next', 'waiting', 'someday', 'done', 'dropped']).optional()
      .describe('Optional lifecycle status to filter by.'),
    context: z.string().optional().describe('Optional context label to filter by.'),
    project_id: z.string().optional().describe('Optional project id to filter by.'),
    due_before: z.string().optional().describe('ISO-8601 timestamp; returns tasks due before it.'),
    tags: z.array(z.string()).optional().describe('Optional list of tags; a task must carry all of them.'),
  });

  constructor(private readonly tasks: TaskService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    return jsonResult(this.tasks.findAll({
      status: input.status,
      context: input.context,
      project_id: input.project_id,
      due_before: input.due_before,
      tag: input.tags,
    }));
  }
}
