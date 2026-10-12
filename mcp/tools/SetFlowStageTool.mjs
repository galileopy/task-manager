// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class SetFlowStageTool {
  name = 'set_flowstage';

  description = `
Set a task's coding-work flow stage AND file it in the bucket that stage implies, in one call — the only way the stage moves. The stages are the user's, configured in the store; list_flow_stages returns them in order with how each files a task:
    - a stage that waits on someone → waiting, with that blocker
    - a stage that waits on no one → next
    - the last stage → the task is completed
    - null → leaves the flow: the stage is cleared and nothing else moves (bucket and blocker stay as they are)

The move is refused as a whole when a bucket rule refuses it — notably a started task cannot move to a waiting stage until it is stopped — and the stage is then left as it was. Leaving a waiting stage clears the blocker.

Parameters:
  - uuid: The task uuid (full UUID or a leading prefix — Taskwarrior matches the START of the uuid, so a last-4 SUFFIX does not resolve). Never an integer id. (required)
  - stage: One of the stages list_flow_stages returns, or null to leave the flow. Any other stage is an error naming the list. (required)

Returns:
  - JSON object of the stored task. An unknown task is an error.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .min(1)
      .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix). Never an integer id.'),
    stage: z.string().min(1).nullable().describe('The flow stage to move the task to; null leaves the flow.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid, stage }) {
    return present(stripId(await this.tasks.setFlowStage(uuid, stage)));
  }
}
