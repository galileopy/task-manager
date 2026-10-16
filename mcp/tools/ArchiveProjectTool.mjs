// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ArchiveProjectTool {
  name = 'archive_project';

  description = `
Archive a project: put all of its open work out of sight at once, keeping it to review later.

Every pending or tickler-asleep task in the project and its subprojects is tagged "archived" and leaves every list (list_tasks, list_inbox, list_tickler, list_projects, the dashboard, and the plugin's reports); each keeps its bucket, so restore_project returns it there. A started task is stopped. Each recurring series in the project is stopped, so it generates nothing while archived. An archived task is still readable by uuid (get_task), and list_tasks with tag "archived" lists them. Completed work is untouched.

Parameters:
  - project: The project name; its subprojects (name.sub) are archived with it, other projects sharing the prefix are not.

Returns:
  - JSON object { project, tasks, series }: how many open tasks were archived and how many recurring series were stopped.
  `.trim();

  inputSchema = z.object({
    project: z.string().min(1).describe('Project to archive, with its subprojects.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ project }) {
    return present(await this.tasks.archiveProject(project));
  }
}
