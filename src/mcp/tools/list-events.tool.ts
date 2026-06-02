import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { EventService } from '../../event/event.service';

export class ListEventsTool implements IServerTool {
  name = 'list_events';

  description = `
List domain events (the audit log) newest-first — created, clarified, completed,
dropped, task_edited, project_* etc. Useful for showing the history of a task or
project. Filter by task_id or project_id, or omit both for everything.

Parameters:
  - task_id: Optional — only events for this task.
  - project_id: Optional — only events for this project.

Returns:
  - Array of events (newest first), each with type, payload, and timestamp.
`.trim();

  inputSchema = z.object({
    task_id: z.string().optional().describe('Optional task id filter.'),
    project_id: z.string().optional().describe('Optional project id filter.'),
  });

  constructor(private readonly events: EventService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    return jsonResult(this.events.findAll(input));
  }
}
