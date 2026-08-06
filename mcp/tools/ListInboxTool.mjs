import { z } from 'zod';
import { stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ListInboxTool {
  name = 'list_inbox';

  description = `
List the GTD inbox — pending tasks awaiting clarification.

A task is in the inbox when it carries no GTD-state tag (next/waiting/someday):
that includes a decision-free capture (+in), a bare task, and one carrying only
topic tags. A still-asleep tickler (a future return date) is excluded. This is
the same reading as the dashboard's inbox bucket and the REST /tasks/inbox route.

Use this to find what needs clarifying, then clarify_task each item into a bucket.

Returns:
  - JSON array of task objects (uuid, description, project, tags, status, urgency).
  `.trim();

  inputSchema = z.object({});

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute() {
    const rows = await this.tasks.inbox();
    return { content: [{ type: 'text', text: JSON.stringify(stripId(rows), null, 2) }] };
  }
}
