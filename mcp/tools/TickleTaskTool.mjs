// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';
import { CLARIFY_BUCKETS } from '../services/TaskService.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class TickleTaskTool {
  name = 'set_tickler';

  description = `
Set a tickler on an EXISTING task — defer it into the tickler in one call. Tags
"+tick" and sets wait+due to the date (a future wait parks the task out of the
pending set until then, so it drops off every list). The task keeps its GTD-state
tag: "+tick" is layered on top of the bucket, so the task wakes back into the
bucket it was filed in. Pass bucket to re-file it in the same call (e.g. a next
task parked as someday until the date). Distinct from Someday (which is
dateless). To create a NEW task straight into the tickler, use add_tickler
instead.

Parameters:
  - uuid: Task uuid — full UUID or a leading prefix (NOT a last-4 suffix — that fails to match). Never an integer id. (required)
  - date: The return date, YYYY-MM-DD (required).
  - bucket: Re-file the task into this bucket before deferring; omit to keep its bucket. One of ${CLARIFY_BUCKETS.map((b) => `"${b}"`).join(', ')}.
  - waitingOn: Who/what the task is blocked on (required for bucket "waiting").

Returns:
  - JSON object of the updated task.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix). Never an integer id.'),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Return date, YYYY-MM-DD.'),
    bucket: z.enum(CLARIFY_BUCKETS).optional().describe('Bucket to re-file the task into before deferring; omit to keep its bucket.'),
    waitingOn: z.string().optional().describe('Who/what the task is blocked on (required for bucket "waiting").'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid, date, bucket, waitingOn }) {
    const task = await this.tasks.tickle(uuid, { date, bucket, waitingOn });
    return present(stripId(task));
  }
}
