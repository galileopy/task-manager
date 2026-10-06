// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class StartTaskTool {
  name = 'start_task';

  description = `
Start working on a Taskwarrior task (marks it active).

A started task is "In Progress" and nothing else, so starting one that is parked
first promotes it to the "next" bucket: the in/waiting/someday/tick tag comes
off, along with any blocker (waitingon) and any tickler defer date. A task
already in "next" is only timed, and so is a "reference" card: it holds no work
to unpark, so it stays a card.

Not for a flow task (one carrying flowstage): the promotion to "next" would
split it from the bucket its stage files it in.

Parameters:
  - uuid: The task uuid (full UUID or a leading prefix — Taskwarrior matches the START of the uuid, so a last-4 SUFFIX does not resolve). Never an integer id — those are relative and shift.

Returns:
  - JSON object of the started task (as stored, so it shows any re-bucketing), or null if it could not be read back.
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
    const task = await this.tasks.start(uuid);
    return present(stripId(task));
  }
}
