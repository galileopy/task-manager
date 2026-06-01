import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { TaskService } from '../../task/task.service';

export class GetReadyTool implements IServerTool {
  name = 'get_ready';

  description = `
"What can I do right now?" — ready next-actions filtered by context, energy, and
available time. Tasks missing energy/estimate satisfy any filter.

Parameters:
  - context: Optional context label; null/empty-context tasks are always included.
  - max_energy: Optional ceiling — low | medium | high.
  - max_minutes: Optional ceiling on estimated minutes.

Returns:
  - Array of ready tasks (oldest first).
`.trim();

  inputSchema = z.object({
    context: z.string().optional().describe('Optional context label.'),
    max_energy: z.enum(['low', 'medium', 'high']).optional().describe('Optional energy ceiling.'),
    max_minutes: z.number().int().positive().optional().describe('Optional ceiling on estimated minutes.'),
  });

  constructor(private readonly tasks: TaskService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    return jsonResult(this.tasks.getReady({
      context: input.context,
      max_energy: input.max_energy,
      max_minutes: input.max_minutes !== undefined ? String(input.max_minutes) : undefined,
    }));
  }
}
