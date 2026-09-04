// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ClarifyTaskTool {
  name = 'clarify_task';

  description = `
Clarify — sort an inbox ("+in") task into a bucket. Clears every GTD-state
tag and sets the target bucket; optionally assigns a project and, for "waiting",
records who it's blocked on. For a dated tickler defer use set_tickler instead.

Parameters:
  - uuid: Task uuid — full UUID or a leading prefix (NOT a last-4 suffix — that fails to match). Never an integer id. (required)
  - bucket: One of "next", "waiting", "someday" (required).
  - project: Project name to file the task under.
  - waitingOn: Who/what the task is blocked on (use with bucket "waiting").

Returns:
  - JSON object of the updated task.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix). Never an integer id.'),
    bucket: z.enum(['next', 'waiting', 'someday']).describe('Target GTD bucket.'),
    project: z.string().optional().describe('Project name to file the task under.'),
    waitingOn: z.string().optional().describe('Who/what the task is blocked on (for bucket "waiting").'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid, ...opts }) {
    const task = await this.tasks.clarify(uuid, opts);
    return present(stripId(task));
  }
}
