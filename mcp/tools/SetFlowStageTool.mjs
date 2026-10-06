// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';
import { FLOW_STAGES, FLOW_STAGE_BUCKET } from '../services/TaskService.mjs';

// One line per stage, read off FLOW_STAGE_BUCKET so the description can't drift
// from the map the service applies.
function stageEffect(stage) {
  const { bucket, waitingon, completes } = FLOW_STAGE_BUCKET[stage];
  if (completes) return `    - ${stage} → the task is completed`;
  return `    - ${stage} → ${bucket}${waitingon ? ` (waitingon "${waitingon}")` : ''}`;
}

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class SetFlowStageTool {
  name = 'set_flowstage';

  description = `
Set a task's coding-work flow stage AND file it in the bucket that stage implies, in one call — the only way the stage moves:
${FLOW_STAGES.map(stageEffect).join('\n')}
    - null → leaves the flow: the stage is cleared and nothing else moves (bucket and blocker stay as they are)

The move is refused as a whole when a bucket rule refuses it — notably a started task cannot move to a waiting stage until it is stopped — and the stage is then left as it was. Leaving a waiting stage clears the blocker.

Parameters:
  - uuid: The task uuid (full UUID or a leading prefix — Taskwarrior matches the START of the uuid, so a last-4 SUFFIX does not resolve). Never an integer id. (required)
  - stage: One of ${FLOW_STAGES.map((s) => `"${s}"`).join(', ')}, in flow order (list_flow_stages returns the same list), or null to leave the flow. (required)

Returns:
  - JSON object of the stored task. An unknown task is an error.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .min(1)
      .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix). Never an integer id.'),
    stage: z.enum(FLOW_STAGES).nullable().describe('The flow stage to move the task to; null leaves the flow.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid, stage }) {
    return present(stripId(await this.tasks.setFlowStage(uuid, stage)));
  }
}
