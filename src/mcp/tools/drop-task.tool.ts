import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { TaskService } from '../../task/task.service';

export class DropTaskTool implements IServerTool {
  name = 'drop_task';

  description = `
Drop a task: mark it "dropped" (won't do). Records the previous status and emits a
"dropped" event. Use complete_task for things actually finished.

Parameters:
  - id: The task id (required).

Returns:
  - The dropped task.
`.trim();

  inputSchema = z.object({
    id: z.string().describe('The task id (required).'),
  });

  constructor(private readonly tasks: TaskService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    return jsonResult(this.tasks.drop(input.id));
  }
}
