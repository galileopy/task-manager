// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';
import { TITLE_RULE, UNIT_RULE } from '../services/title.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class AddTicklerTool {
  name = 'add_tickler';

  description = `
Add a NEW task straight into the tickler — capture and defer in one call. The
task is born parked: tagged "+tick" with wait+due set to the return date, so it
leaves the pending set until then and shows only in the tickler (never the
inbox). Use this for "remind me about X on <date>" without a separate clarify
step. To defer a task that already exists, use set_tickler instead.

${TITLE_RULE}

${UNIT_RULE}

Parameters:
  - description: The task title. (required)
  - date: The return date, YYYY-MM-DD (required).

Returns:
  - JSON object of the created task.
  `.trim();

  inputSchema = z.object({
    description: z.string().min(1).describe('The task title — one short line; context goes in annotations.'),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Return date, YYYY-MM-DD.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ description, date }) {
    const task = await this.tasks.addTickler(description, { date });
    return present(this.tasks.titleAdvisory(stripId(task), description));
  }
}
