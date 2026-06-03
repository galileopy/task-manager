import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { TaskService } from '../../task/task.service';

export class GetTodayTool implements IServerTool {
  name = 'get_today';

  description = `
Daily check-in: the day's posture at a glance.

Parameters: none.

Returns:
  - { inbox_count, ready, overdue, default_context } where ready is for the
    user's default context and overdue lists past-due, not-done tasks.
`.trim();

  inputSchema = z.object({});

  constructor(private readonly tasks: TaskService) {}

  async execute(): Promise<ToolResult> {
    return jsonResult(this.tasks.getToday());
  }
}
