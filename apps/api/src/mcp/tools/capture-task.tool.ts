import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { TaskService } from '../../task/task.service';

export class CaptureTaskTool implements IServerTool {
  name = 'capture_task';

  description = `
Capture a thought into the GTD inbox. Title-first; no triage decisions here.

Parameters:
  - title: The task title (required, non-empty).
  - notes: Optional free-text notes.
  - tags: Optional list of tag strings.

Returns:
  - The created task (status "inbox").
`.trim();

  inputSchema = z.object({
    title: z.string().min(1).describe('The task title (required, non-empty).'),
    notes: z.string().optional().describe('Optional free-text notes.'),
    tags: z.array(z.string()).optional().describe('Optional list of tag strings.'),
  });

  constructor(private readonly tasks: TaskService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    return jsonResult(this.tasks.create(input as any));
  }
}
