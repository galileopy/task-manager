import { z } from 'zod';
import { stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class DeleteTaskTool {
  name = 'delete_task';

  description = `
Delete a Taskwarrior task — the GTD "drop". The task is not purged: it still exists with
status "deleted" and can be recovered until a purge. Use this instead of completing a task
you decided not to do.

Parameters:
  - uuid: The task uuid (full or last 4 characters). Never an integer id — those are relative and shift. (required)

Returns:
  - JSON object of the deleted task (status "deleted"), or null if it could not be read back.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .min(1)
      .describe('Task uuid (full or last 4 chars). Never an integer id.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid }) {
    const task = await this.tasks.delete(uuid);
    return { content: [{ type: 'text', text: JSON.stringify(stripId(task), null, 2) }] };
  }
}
