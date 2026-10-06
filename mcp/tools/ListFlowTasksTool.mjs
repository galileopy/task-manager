// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';
import { FLOW_STAGES, FLOW_STAGE_BUCKET } from '../services/TaskService.mjs';

// The blocker each stage already waits on, read off FLOW_STAGE_BUCKET so the
// description of "blocked" can't drift from the map isFlowBlocked reads.
const STAGE_DEFAULTS = FLOW_STAGES.filter((s) => FLOW_STAGE_BUCKET[s].waitingon)
  .map((s) => `${s} → "${FLOW_STAGE_BUCKET[s].waitingon}"`)
  .join(', ');

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ListFlowTasksTool {
  name = 'list_flow_tasks';

  description = `
List the coding-work flow as a board: every task carrying a flowstage, grouped one entry per stage in flow order (${FLOW_STAGES.join(' → ')}), empty stages included. The stage, not the bucket, decides the group. Open, tickler-asleep and completed (merged) tasks are listed; deleted ones are not. Within a stage tasks follow chain order ("[n/N] " title prefix).

Each task carries \`blocked\`: true when it waits on someone its stage does not expect (${STAGE_DEFAULTS}; other stages expect nobody). block_flow_task / unblock_flow_task set and clear it. This is the same reading as the REST GET /flow/tasks route and the app's Flow board.

Parameters:
  - gtdparent: Only tasks whose gtdparent is this card (its uuid or a leading prefix).
  - project: Only tasks in this project.
  - stage: Only this stage's group.
  - fields: Array of field names to return per task (compact output). uuid and blocked are always kept.

Returns:
  - JSON object { stages: [{ stage, tasks }] }.
  `.trim();

  inputSchema = z.object({
    gtdparent: z
      .string()
      .optional()
      .describe('Restrict to children of this card (its uuid or a leading prefix).'),
    project: z.string().optional().describe('Restrict to this project name.'),
    stage: z.enum(FLOW_STAGES).optional().describe('Return only this stage\'s group.'),
    fields: z
      .array(z.string())
      .optional()
      .describe('Return only these fields per task (uuid and blocked always kept). Compact output.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute(args) {
    const { stages } = await this.tasks.flowTasks(args);
    return present({ stages: stages.map(({ stage, tasks }) => ({ stage, tasks: stripId(tasks) })) });
  }
}
