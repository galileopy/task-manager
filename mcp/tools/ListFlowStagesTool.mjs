// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ListFlowStagesTool {
  name = 'list_flow_stages';

  description = `
List the coding-work flow stages a task's \`flowstage\` can hold, in flow order — the values set_flowstage accepts for stage, the only way a task's stage moves — and how each files a task. The stages are the user's: the store's own uda.flowstage.values, with a stage's blocker set by flowstage.<stage>.waitingon.

Parameters: none.

Returns:
  - JSON object { stages: [...], filing: { <stage>: { bucket, waitingon? } | { completes: true } } }, stages first to last. The last stage completes the task.
  `.trim();

  inputSchema = z.object({});

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute() {
    return present(await this.tasks.flowConfig());
  }
}
