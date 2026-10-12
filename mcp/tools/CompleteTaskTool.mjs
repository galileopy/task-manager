// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class CompleteTaskTool {
  name = 'complete_task';

  description = `
Mark a Taskwarrior task as done.

On a flow task (one carrying flowstage) this closes it at the last flow stage (list_flow_stages): the stage is set to it and its bucket and blocker cleared — the same close as set_flowstage to that stage, the preferred way to close one.

Parameters:
  - uuid: The task uuid (full UUID or a leading prefix — Taskwarrior matches the START of the uuid, so a last-4 SUFFIX does not resolve). Never an integer id — those are relative and shift.

Returns:
  - JSON object of the completed task, or null if it could not be read back.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .min(1)
      .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix — that fails to match). Never an integer id.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid }) {
    const task = await this.tasks.done(uuid);
    return present(stripId(task));
  }
}
