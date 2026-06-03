import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { ProjectService } from '../../project/project.service';

export class UpdateProjectTool implements IServerTool {
  name = 'update_project';

  description = `
Update a project's attributes. Only the fields you pass are changed.

Parameters:
  - id: The project id (required).
  - name, outcome, review_cadence_days, last_reviewed_at: Optional fields to set.
  - status: Optional lifecycle — active | on_hold | completed | dropped.

Returns:
  - The updated project, with tasks, next_action, and stuck.
`.trim();

  inputSchema = z.object({
    id: z.string().describe('The project id (required).'),
    name: z.string().optional().describe('Optional new name.'),
    outcome: z.string().optional().describe('Optional desired outcome.'),
    status: z.enum(['active', 'on_hold', 'completed', 'dropped']).optional()
      .describe('Optional lifecycle status.'),
    review_cadence_days: z.number().int().positive().optional()
      .describe('Optional review interval in days.'),
    last_reviewed_at: z.string().optional().describe('Optional ISO-8601 last-reviewed timestamp.'),
  });

  constructor(private readonly projects: ProjectService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    const { id, ...dto } = input;
    return jsonResult(this.projects.update(id, dto as any));
  }
}
