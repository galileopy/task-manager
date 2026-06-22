import { z } from 'zod';
import { stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class AddTaskTool {
  name = 'add_task';

  description = `
Create a new Taskwarrior task.

Parameters:
  - description: The task description (required).
  - project: Project name to file it under.
  - tags: Array of tags to attach (without leading "+").
  - priority: One of "H", "M", "L".
  - due: A due date Taskwarrior understands (ISO-8601 or a synonym like "eod", "friday").

Returns:
  - JSON object of the created task (including its uuid), or a status message if it could not be read back.
  `.trim();

  inputSchema = z.object({
    description: z.string().min(1).describe('The task description.'),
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
    return { content: [{ type: 'text', text: JSON.stringify(stripId(task), null, 2) }] };
  }
}
