import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { TaskService } from '../../task/task.service';

export class ClarifyTaskTool implements IServerTool {
  name = 'clarify_task';

  description = `
Clarify an inbox task: decide what it is and where it goes, in one step. Only
tasks currently in "inbox" can be clarified.

Parameters:
  - id: The task id (required).
  - status: Outcome — next | waiting | someday | done | dropped (required).
  - project_id, context, energy, time_estimate_minutes, due_at, notes: Optional
    attributes to set while clarifying.
  - waiting_on: Required when status is "waiting" — who/what it is blocked on.

Returns:
  - The updated task.
`.trim();

  inputSchema = z.object({
    id: z.string().describe('The task id (required).'),
    status: z.enum(['next', 'waiting', 'someday', 'done', 'dropped'])
      .describe('Outcome of clarification.'),
    project_id: z.string().optional().describe('Optional project to attach the task to.'),
    context: z.string().optional().describe('Optional context label.'),
    energy: z.enum(['low', 'medium', 'high']).optional().describe('Optional energy level.'),
    time_estimate_minutes: z.number().int().positive().optional().describe('Optional estimate in minutes.'),
    due_at: z.string().optional().describe('Optional ISO-8601 due timestamp.'),
    waiting_on: z.string().optional().describe('Required when status is "waiting".'),
    notes: z.string().optional().describe('Optional free-text notes.'),
  });

  constructor(private readonly tasks: TaskService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    const { id, ...dto } = input;
    return jsonResult(this.tasks.clarify(id, dto as any));
  }
}
