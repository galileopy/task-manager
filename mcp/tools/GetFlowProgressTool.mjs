// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class GetFlowProgressTool {
  name = 'get_flow_progress';

  description = `
How far one project's work has moved through the coding-work flow: the project's tasks grouped by flowstage in flow order (list_flow_stages), empty stages included, plus the open tasks that carry no stage. Those have not started, and are listed apart so they can be staged. The total counts both. Reference cards, deleted tasks and tasks completed without a stage are left out. This is the same reading as the REST GET /flow/progress route and the app's Flow board header.

Parameters:
  - project: The project to report (subprojects included).

A staged task whose annotations carry a GitLab merge request URL gets \`mr\`: the latest such URL and, while the task is open, the approvals GitLab still wants (read through the user's glab, cached for a minute). Without glab, or when the MR cannot be read, \`mr\` holds the URL alone.

Returns:
  - JSON object { project, total, stages: [{ stage, tasks: [{ uuid, description, mr?: { url, approvalsRequired?, approvalsLeft? } }] }], unstaged: [{ uuid, description }] }.
  `.trim();

  inputSchema = z.object({
    project: z.string().min(1).describe('The project to report; subprojects are included.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ project }) {
    return present(await this.tasks.flowProgress({ project }));
  }
}
