// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';
import { REOPEN_BUCKETS } from '../services/TaskService.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ReopenTaskTool {
  name = 'reopen_task';

  description = `
Reopen a completed or deleted (dropped) Taskwarrior task — back to pending, with its end date cleared.

With no bucket the task keeps the tags it closed with, so it returns to the bucket it was in. A bucket re-files it on the way back, replacing its state tag. A task that is already pending is returned unchanged.

Parameters:
  - uuid: The task uuid (full UUID or a leading prefix — Taskwarrior matches the START of the uuid, so a last-4 SUFFIX does not resolve). Never an integer id. (required)
  - bucket: Optional — one of ${REOPEN_BUCKETS.map((b) => `"${b}"`).join(', ')}.
  - waitingOn: Who/what the task is blocked on — required with bucket "waiting".

Returns:
  - JSON object of the reopened task.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .min(1)
      .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix). Never an integer id.'),
    bucket: z.enum(REOPEN_BUCKETS).optional().describe('Bucket to re-file the task into; omit to keep its tags.'),
    waitingOn: z.string().optional().describe('Who/what the task is blocked on (required for bucket "waiting").'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid, ...opts }) {
    const task = await this.tasks.reopen(uuid, opts);
    return present(stripId(task));
  }
}
