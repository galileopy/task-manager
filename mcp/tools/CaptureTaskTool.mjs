// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';
import { TITLE_RULE, UNIT_RULE } from '../services/title.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class CaptureTaskTool {
  name = 'capture_task';

  description = `
Capture — drop a new task into the inbox. It is tagged "+in" with no project
and no other decisions; use clarify_task later to sort it into a bucket. Use this
(not add_task) for a spontaneous, undecided capture.

${TITLE_RULE}

${UNIT_RULE}

Parameters:
  - description: The task title (required).

Returns:
  - JSON object of the created task (including its uuid).
  `.trim();

  inputSchema = z.object({
    description: z.string().min(1).describe('The task title — one short line; context goes in annotations.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ description }) {
    const task = await this.tasks.capture(description);
    return present(this.tasks.titleAdvisory(stripId(task), description));
  }
}
