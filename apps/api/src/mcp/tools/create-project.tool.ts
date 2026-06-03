import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { ProjectService } from '../../project/project.service';

export class CreateProjectTool implements IServerTool {
  name = 'create_project';

  description = `
Create a project — a multi-step outcome that next-actions hang off of. Tasks are
attached separately via capture_task/clarify_task with the returned project_id.

Parameters:
  - name: The project name (required, non-empty).
  - outcome: Optional one-line description of "done looks like…".
  - review_cadence_days: Optional review interval in days (default 7).

Returns:
  - The created project (status "active"), with tasks, next_action, and stuck.
`.trim();

  inputSchema = z.object({
    name: z.string().min(1).describe('The project name (required, non-empty).'),
    outcome: z.string().optional().describe('Optional one-line desired outcome.'),
    review_cadence_days: z.number().int().positive().optional()
      .describe('Optional review interval in days (default 7).'),
  });

  constructor(private readonly projects: ProjectService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    return jsonResult(this.projects.create(input as any));
  }
}
