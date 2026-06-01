import { z } from 'zod';
import { IServerTool, ToolResult, jsonResult } from '../types/server-tool';
import { ProjectService } from '../../project/project.service';

export class ListProjectsTool implements IServerTool {
  name = 'list_projects';

  description = `
List all projects with their next action and a "stuck" flag (active project with
no next action).

Parameters: none.

Returns:
  - Array of projects, each with next_action and stuck fields.
`.trim();

  inputSchema = z.object({});

  constructor(private readonly projects: ProjectService) {}

  async execute(): Promise<ToolResult> {
    return jsonResult(this.projects.findAll());
  }
}
