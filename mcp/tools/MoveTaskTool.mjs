// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class MoveTaskTool {
  name = 'move_task';

  description = `
Move a task in the user's manual work order: place it directly above ("before") or below ("after") another task. The order is the one the dashboard sorts by "Rank": ranked tasks first, lowest rank first, then every unranked task by urgency. It is one global order, so the move holds in every list both tasks appear in. Only the "rank" field changes; the bucket, tags and everything else stay as they are.

Parameters:
  - uuid: The task to move (full UUID or a leading prefix — Taskwarrior matches the START of the uuid, so a last-4 SUFFIX does not resolve). Never an integer id. (required)
  - before: The anchor task to place it directly above.
  - after: The anchor task to place it directly below.
  Give exactly one of before / after, naming a different, open task.

Returns:
  - JSON object of the moved task, its new "rank" included. An unknown task or anchor is an error.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .min(1)
      .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix). Never an integer id.'),
    before: anchor('above'),
    after: anchor('below'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid, before, after }) {
    return present(stripId(await this.tasks.move(uuid, { before, after })));
  }
}

function anchor(where) {
  return z
    .string()
    .min(1)
    .optional()
    .describe(`Uuid of the task to place this one directly ${where}. Full UUID or a leading prefix.`);
}
