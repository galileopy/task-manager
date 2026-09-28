// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ListTicklerTool {
  name = 'list_tickler';

  description = `
List the tickler — tasks deferred to a future date, asleep until it arrives.

Covers both ways a task defers: a future wait date (set by add_tickler /
set_tickler) and a +tick task carrying its return date in due alone. A task
whose date has passed is awake and shows in the inbox instead, not here. Same
reading as the dashboard's tickler tab and the REST /tasks/tickler route.

Use this to see what is parked and when it comes back; the inbox deliberately
hides these, so this is the only list that shows them.

Parameters:
  - fields: Array of field names to return per task (compact output, e.g. ["description","project"]). uuid is always included.

Returns:
  - JSON array of task objects (uuid, description, project, tags, status, urgency).
  `.trim();

  inputSchema = z.object({
    fields: z
      .array(z.string())
      .optional()
      .describe('Return only these fields per task (uuid always kept). Compact output.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ fields }) {
    const rows = await this.tasks.tickler({ fields });
    return present(stripId(rows));
  }
}
