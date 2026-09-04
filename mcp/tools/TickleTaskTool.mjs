// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class TickleTaskTool {
  name = 'set_tickler';

  description = `
Set a tickler on an EXISTING task — defer it into the tickler in one call. Tags
"+tick", sets wait+due to the date (a future wait parks the task out of the
pending set until then, so it drops off every list), and clears the GTD-state
tags. Distinct from Someday (which is dateless). To create a NEW task straight
into the tickler, use add_tickler instead.

Parameters:
  - uuid: Task uuid — full UUID or a leading prefix (NOT a last-4 suffix — that fails to match). Never an integer id. (required)
  - date: The return date, YYYY-MM-DD (required).

Returns:
  - JSON object of the updated task.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix). Never an integer id.'),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Return date, YYYY-MM-DD.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid, date }) {
    const task = await this.tasks.tickle(uuid, { date });
    return present(stripId(task));
  }
}
