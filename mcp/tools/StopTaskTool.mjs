// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class StopTaskTool {
  name = 'stop_task';

  description = `
Stop working on a Taskwarrior task (clears its active state without completing it).

Parameters:
  - uuid: The task uuid (full UUID or a leading prefix — Taskwarrior matches the START of the uuid, so a last-4 SUFFIX does not resolve). Never an integer id — those are relative and shift.

Returns:
  - JSON object of the stopped task, or null if it could not be read back.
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
    const task = await this.tasks.stop(uuid);
    return present(stripId(task));
  }
}
