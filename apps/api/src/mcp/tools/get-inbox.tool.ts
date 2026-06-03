import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { TaskService } from '../../task/task.service';

export class GetInboxTool implements IServerTool {
  name = 'get_inbox';

  description = `
Get the GTD inbox: unclarified tasks that are not deferred into the future.

Parameters: none.

Returns:
  - { count, items } where items are inbox tasks (oldest first).
`.trim();

  inputSchema = z.object({});

  constructor(private readonly tasks: TaskService) {}

  async execute(): Promise<ToolResult> {
    return jsonResult(this.tasks.getInbox());
  }
}
