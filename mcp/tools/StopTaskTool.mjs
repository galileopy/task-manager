import { z } from 'zod';
import { stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class StopTaskTool {
  name = 'stop_task';

  description = `
Stop working on a Taskwarrior task (clears its active state without completing it).

Parameters:
  - uuid: The task uuid (full or last 4 characters). Never an integer id — those are relative and shift.

Returns:
  - JSON object of the stopped task, or null if it could not be read back.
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
    const task = await this.tasks.stop(uuid);
    return { content: [{ type: 'text', text: JSON.stringify(stripId(task), null, 2) }] };
  }
}
