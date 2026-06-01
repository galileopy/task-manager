import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { TaskService } from '../../task/task.service';

export class CompleteTaskTool implements IServerTool {
  name = 'complete_task';

  description = `
Mark a task done. Records done_at and emits a "completed" event.

Parameters:
  - id: The task id (required).

Returns:
  - The completed task.
`.trim();

  inputSchema = z.object({
    id: z.string().describe('The task id (required).'),
  });

  constructor(private readonly tasks: TaskService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    return jsonResult(this.tasks.complete(input.id));
  }
}
