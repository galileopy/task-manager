import { z } from 'zod';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ListProjectsTool {
  name = 'list_projects';

  description = `
List all projects that have pending Taskwarrior tasks, with a count per project.

Parameters: none.

Returns:
  - JSON array of { project, count } objects, sorted by project name.
  `.trim();

  inputSchema = z.object({});

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute() {
    const rows = await this.tasks.projects();
    return { content: [{ type: 'text', text: JSON.stringify(rows, null, 2) }] };
  }
}
