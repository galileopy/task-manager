// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';
import { TITLE_RULE, UNIT_RULE } from '../services/title.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class AddTaskTool {
  name = 'add_task';

  description = `
Create a new Taskwarrior task.

${TITLE_RULE}

${UNIT_RULE}

Parameters:
  - description: The task title (required).
  - project: Project name to file it under.
  - tags: Array of tags to attach (without leading "+").
  - priority: One of "H", "M", "L".
  - due: A due date Taskwarrior understands (ISO-8601 or a synonym like "eod", "friday").

Returns:
  - JSON object of the created task (including its uuid), or a status message if it could not be read back.
  `.trim();

  inputSchema = z.object({
    description: z.string().min(1).describe('The task title — one short line; context goes in annotations.'),
    project: z.string().optional().describe('Project name to file the task under.'),
    tags: z
      .array(z.string())
      .optional()
      .describe('Tags to attach, without the leading +.'),
    priority: z.enum(['H', 'M', 'L']).optional().describe('Task priority.'),
    due: z
      .string()
      .optional()
      .describe('Due date — ISO-8601 or a Taskwarrior synonym (eod, friday).'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute(input) {
    const { description, ...opts } = input;
    const task = await this.tasks.add(description, opts);
    return present(this.tasks.titleAdvisory(stripId(task), description));
  }
}
