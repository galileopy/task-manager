// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class UnblockFlowTaskTool {
  name = 'unblock_flow_task';

  description = `
Clear a flow task's blocker: re-file it in the bucket and default blocker its current flowstage implies, exactly as set_flowstage to the same stage would. The undo of block_flow_task.

Refused when the task has no flowstage or is merged or closed.

Parameters:
  - uuid: The task uuid (full UUID or a leading prefix — Taskwarrior matches the START of the uuid, so a last-4 SUFFIX does not resolve). Never an integer id. (required)

Returns:
  - JSON object of the stored task. An unknown task is an error.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .min(1)
      .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix). Never an integer id.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid }) {
    return present(stripId(await this.tasks.unblockFlowTask(uuid)));
  }
}
