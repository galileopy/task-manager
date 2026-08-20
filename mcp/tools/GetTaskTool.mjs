import { z } from 'zod';
import { stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class GetTaskTool {
  name = 'get_task';

  description = `
Fetch tasks by uuid — the lookup list_tasks can't serve (it filters by status, project, tag, or text only).

Parameters:
  - uuid: A full task uuid, or a leading prefix (Taskwarrior matches the start of the uuid; a last-4 suffix does NOT resolve). Input that is not uuid-shaped matches nothing.
  - fields: Array of field names to return per task (compact output, e.g. ["description","project","status"]). uuid is always included.

Returns:
  - JSON array of matching task objects (a prefix may match more than one; unknown or non-uuid input returns []).
  `.trim();

  inputSchema = z.object({
    uuid: z.string().describe('Full task uuid or a leading prefix.'),
    fields: z
      .array(z.string())
      .optional()
      .describe('Return only these fields per task (uuid always kept). Compact output.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid, fields }) {
    const rows = await this.tasks.get(uuid, { fields });
    return { content: [{ type: 'text', text: JSON.stringify(stripId(rows), null, 2) }] };
  }
}
