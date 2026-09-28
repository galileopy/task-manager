// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ListInboxTool {
  name = 'list_inbox';

  description = `
List the GTD inbox — pending tasks awaiting clarification.

A task is in the inbox when it carries no GTD-state tag (next/waiting/someday/reference):
that includes a decision-free capture (+in), a bare task, and one carrying only
topic tags. A still-asleep tickler (a future return date) is excluded. This is
the same reading as the dashboard's inbox bucket and the REST /tasks/inbox route.

Use this to find what needs clarifying, then clarify_task each item into a bucket.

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
    const rows = await this.tasks.inbox({ fields });
    return present(stripId(rows));
  }
}
