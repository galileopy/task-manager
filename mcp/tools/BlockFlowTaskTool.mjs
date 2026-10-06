// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class BlockFlowTaskTool {
  name = 'block_flow_task';

  description = `
Mark a flow task blocked: file it in waiting on \`on\` while its flowstage stays where it is, so list_flow_tasks reports it blocked at that stage. Use it when the work cannot go on until someone else acts; unblock_flow_task undoes it.

Refused when the task has no flowstage, is merged or closed, is started (stop it first), or when \`on\` is the blocker its stage already waits on — that would mark nothing.

Parameters:
  - uuid: The task uuid (full UUID or a leading prefix — Taskwarrior matches the START of the uuid, so a last-4 SUFFIX does not resolve). Never an integer id. (required)
  - on: Who or what the task is blocked on (e.g. "galileo", "design review"). (required)
  - note: Why it is blocked; annotated on the task.

Returns:
  - JSON object of the stored task. An unknown task is an error.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .min(1)
      .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix). Never an integer id.'),
    on: z.string().trim().min(1).describe('Who or what the task is blocked on.'),
    note: z.string().min(1).optional().describe('Why it is blocked; annotated on the task.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid, on, note }) {
    return present(stripId(await this.tasks.blockFlowTask(uuid, { on, note })));
  }
}
