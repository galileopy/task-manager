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
  - tags: The COMPLETE desired tag set, without leading "+" — this REPLACES every existing tag (pass [] to clear them all). Use it when you know the final set; use addTags/removeTags to adjust without knowing it.
  - addTags: Tags to add, without the leading "+".
  - removeTags: Tags to remove, without the leading "-".

Only the fields you pass are changed; omitted fields are left untouched. At least one change must be supplied — a call that carries no recognized change is rejected rather than silently doing nothing (which is also what a misspelled parameter name looks like, since unknown parameters are dropped during validation).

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
    tags: z
      .array(z.string())
      .optional()
      .describe('The complete desired tag set (replaces all existing tags; [] clears them).'),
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
    this.#assertHasChanges(uuid, spec);
    const task = await this.tasks.modify(uuid, spec);
    return { content: [{ type: 'text', text: JSON.stringify(stripId(task), null, 2) }] };
  }

  // The service treats a change-free spec as a no-op read and hands back the
  // task, so without this guard a dropped param (a misspelling — unknown keys
  // are stripped by validation) returns a full task payload that reads as
  // success. Fail loudly instead; the REST PATCH route keeps the permissive
  // no-op behaviour, which is what a PATCH with an empty body should do.
  #assertHasChanges(uuid, spec) {
    if (Object.keys(spec).length > 0) return;
    // Name the accepted params off the schema itself, so this message cannot go
    // stale when one is added or renamed.
    const accepted = Object.keys(this.inputSchema.shape)
      .filter((key) => key !== 'uuid')
      .join(', ');
    throw new Error(
      `${this.name}: no changes supplied for ${uuid}. Pass at least one of ${accepted} `
      + `(a misspelled parameter name is dropped during validation and looks like this).`,
    );
  }
}
