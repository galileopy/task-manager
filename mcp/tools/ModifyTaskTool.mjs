import { z } from 'zod';
import { stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ModifyTaskTool {
  name = 'modify_task';

  description = `
Modify an existing Taskwarrior task — set or clear its attributes and add/remove tags in one call.

Parameters:
  - uuid: The task uuid (full UUID or a leading prefix — Taskwarrior matches the START of the uuid, so a last-4 SUFFIX does not resolve). Never an integer id — those are relative and shift. (required)
  - description: New description text.
  - project: Project name to file it under. Pass null (or "") to clear the project. Assigning a new project name creates that project implicitly.
  - priority: One of "H", "M", "L". Pass null to clear the priority.
  - due: A due date Taskwarrior understands (ISO-8601 or a synonym like "eod", "friday"). Pass null to clear it.
  - wait: A wait date (task is hidden until then). Pass null to clear it.
  - addTags: Tags to add, without the leading "+".
  - removeTags: Tags to remove, without the leading "-".

Only the fields you pass are changed; omitted fields are left untouched. At least one change must be supplied.

Returns:
  - JSON object of the modified task, or null if it could not be read back.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .min(1)
      .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix — that fails to match). Never an integer id.'),
    description: z.string().min(1).optional().describe('New description text.'),
    project: z
      .string()
      .nullable()
      .optional()
      .describe('Project name to file the task under; null/"" clears it.'),
    priority: z
      .enum(['H', 'M', 'L'])
      .nullable()
      .optional()
      .describe('Task priority; null clears it.'),
    due: z
      .string()
      .nullable()
      .optional()
      .describe('Due date — ISO-8601 or a Taskwarrior synonym (eod, friday); null clears it.'),
    wait: z
      .string()
      .nullable()
      .optional()
      .describe('Wait date — task is hidden until then; null clears it.'),
    addTags: z
      .array(z.string())
      .optional()
      .describe('Tags to add, without the leading +.'),
    removeTags: z
      .array(z.string())
      .optional()
      .describe('Tags to remove, without the leading -.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute(input) {
    const { uuid, ...spec } = input;
    const task = await this.tasks.modify(uuid, spec);
    return { content: [{ type: 'text', text: JSON.stringify(stripId(task), null, 2) }] };
  }
}
