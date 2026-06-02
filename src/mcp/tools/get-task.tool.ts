import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { TaskService } from '../../task/task.service';

export class GetTaskTool implements IServerTool {
  name = 'get_task';

  description = `
Fetch a single task by id.

Parameters:
  - id: The task id (required).

Returns:
  - The task, or a not-found error.
`.trim();

  inputSchema = z.object({
    id: z.string().describe('The task id (required).'),
  });

  constructor(private readonly tasks: TaskService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    return jsonResult(this.tasks.findOne(input.id));
  }
}
