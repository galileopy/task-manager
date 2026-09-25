// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ListFlowStagesTool {
  name = 'list_flow_stages';

  description = `
List the coding-work flow stages a task's \`flowstage\` can hold, in flow order — the values modify_task and bulk_modify_tasks accept for flowstage, and set_flowstage accepts for stage.

Parameters: none.

Returns:
  - JSON object { stages: [...] }, first stage to last.
  `.trim();

  inputSchema = z.object({});

  constructor(tasks) {
    this.tasks = tasks;
  }

  execute() {
    return present({ stages: this.tasks.flowStages() });
  }
}
