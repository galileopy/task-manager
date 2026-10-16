// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ListProjectsTool {
  name = 'list_projects';

  description = `
List all projects that have pending Taskwarrior tasks, with a count per project. Archived projects (archive_project) are left out; pass archived: true to list them instead.

Parameters:
  - archived: true lists the archived projects, counting their archived open tasks and stopped recurring series. Defaults to false.

Returns:
  - JSON array of { project, count } objects, sorted by project name.
  `.trim();

  inputSchema = z.object({
    archived: z.boolean().optional().describe('List the archived projects instead of the live ones.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ archived } = {}) {
    const rows = await this.tasks.projects({ archived });
    return present(rows);
  }
}
