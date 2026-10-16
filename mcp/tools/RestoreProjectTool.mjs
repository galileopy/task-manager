// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class RestoreProjectTool {
  name = 'restore_project';

  description = `
Restore an archived project (archive_project): every archived task in it and its subprojects comes back to the bucket it was in, and each stopped recurring series runs again with its own end date. The occurrences a series missed while archived are not generated as a backlog — only the current one is.

Parameters:
  - project: The project name, as list_projects with archived: true lists it.

Returns:
  - JSON object { project, tasks, series }: how many tasks and recurring series were restored.
  `.trim();

  inputSchema = z.object({
    project: z.string().min(1).describe('Archived project to restore, with its subprojects.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ project }) {
    return present(await this.tasks.restoreProject(project));
  }
}
