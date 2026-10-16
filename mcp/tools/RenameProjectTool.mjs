// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class RenameProjectTool {
  name = 'rename_project';

  description = `
Rename a project. Its open, tickler-asleep and archived tasks and its recurring series move to the new name, and so do its subprojects (api.sub becomes gateway.sub); a project that only shares the name as a prefix (api-utilities) is left alone. Completed tasks keep the name they were done under.

Parameters:
  - project: The current project name.
  - to: The new name: letters, digits, "_" and "-", with "." between a parent and its subproject. Refused when a live or archived project already holds it.

Returns:
  - JSON object { project, to, tasks }: the old and new names and how many tasks moved.
  `.trim();

  inputSchema = z.object({
    project: z.string().min(1).describe('Current project name.'),
    to: z.string().min(1).describe('New project name.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ project, to }) {
    return present(await this.tasks.renameProject(project, to));
  }
}
