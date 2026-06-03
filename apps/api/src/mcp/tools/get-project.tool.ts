import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { ProjectService } from '../../project/project.service';

export class GetProjectTool implements IServerTool {
  name = 'get_project';

  description = `
Get one project with its full task list and review state.

Parameters:
  - id: The project id (required).

Returns:
  - The project plus tasks (newest first) and a "stuck" flag (active project with
    no next action).
`.trim();

  inputSchema = z.object({
    id: z.string().describe('The project id (required).'),
  });

  constructor(private readonly projects: ProjectService) {}

  async execute(input: z.infer<typeof this.inputSchema>): Promise<ToolResult> {
    return jsonResult(this.projects.findOne(input.id));
  }
}
