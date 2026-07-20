import { z } from 'zod';
import { stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class CaptureTaskTool {
  name = 'gtd_capture';

  description = `
GTD capture — drop a new task into the inbox. It is tagged "+in" with no project
and no other decisions; use gtd_clarify later to sort it into a bucket. Use this
(not add_task) for a spontaneous, undecided capture.

Parameters:
  - description: The task description (required).

Returns:
  - JSON object of the created task (including its uuid).
  `.trim();

  inputSchema = z.object({
    description: z.string().min(1).describe('The task description.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ description }) {
    const task = await this.tasks.capture(description);
    return { content: [{ type: 'text', text: JSON.stringify(stripId(task), null, 2) }] };
  }
}
