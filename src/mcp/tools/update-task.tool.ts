import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { TaskService } from '../../task/task.service';

export class UpdateTaskTool implements IServerTool {
  name = 'update_task';

  description = `
Update any of a task's attributes, including its status — the general edit verb.
Unlike clarify_task (inbox-only), this works on a task in any state, so it is how
you move a task between states post-clarification, e.g. next → waiting (handed off)
or back. Only the fields you pass are changed.

Parameters:
  - id: The task id (required).
  - status: Lifecycle — inbox | next | waiting | someday | done | dropped.
    waiting_on is required (here or already set) when moving to "waiting".
  - title, notes, project_id, context, energy, time_estimate_minutes, due_at,
    defer_until, waiting_on, priority, tags, parent_task_id: Optional fields to set.
    Pass "" to clear a string field.

Returns:
  - The updated task.
`.trim();

  inputSchema = z.object({
    id: z.string().describe('The task id (required).'),
    title: z.string().optional().describe('Optional new title.'),
    notes: z.string().optional().describe('Optional free-text notes.'),
    status: z.enum(['inbox', 'next', 'waiting', 'someday', 'done', 'dropped']).optional()
      .describe('Optional lifecycle status. waiting requires waiting_on.'),
    project_id: z.string().optional().describe('Optional project id to attach to.'),
    context: z.string().optional().describe('Optional context label.'),
    energy: z.enum(['low', 'medium', 'high']).optional().describe('Optional energy level.'),
    time_estimate_minutes: z.number().int().positive().optional().describe('Optional estimate in minutes.'),
    due_at: z.string().optional().describe('Optional ISO-8601 due timestamp.'),
    defer_until: z.string().optional().describe('Optional ISO-8601 defer (tickler) timestamp.'),
    waiting_on: z.string().optional().describe('Who/what it is blocked on; required when status is "waiting".'),
    priority: z.enum(['low', 'normal', 'high']).optional().describe('Optional priority.'),
    tags: z.array(z.string()).optional().describe('Optional list of tags (replaces existing).'),
    parent_task_id: z.string().optional().describe('Optional parent task id (subtask hierarchy).'),
  });

  constructor(private readonly tasks: TaskService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    const { id, ...dto } = input;
    return jsonResult(this.tasks.update(id, dto as any));
  }
}
