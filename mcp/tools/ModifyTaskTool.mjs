// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';
import { TITLE_RULE } from '../services/title.mjs';
import { FLOW_STAGES } from '../services/TaskService.mjs';

// The closed value sets Taskwarrior declares for these UDAs (uda.energy.values /
// uda.brainpower.values in mcp/taskrc.contract-snippet) — keep the two in sync. Held
// locally rather than in @task-manager/shared for the same reason TaskService keeps its
// tag vocabulary local: this package must stay dependency-light enough to run as
// the standalone stdio MCP. Both the schema and the description below derive from
// these, so neither can drift from the other.
const ENERGY_VALUES = ['high', 'medium', 'low'];
const BRAINPOWER_VALUES = ['H', 'M', 'L'];

const quoted = (values) => values.map((v) => `"${v}"`).join(', ');

// Exported so bulk_modify_tasks takes the same change params (minus `uuid`)
// instead of re-spelling them.
export const MODIFY_TASK_SCHEMA = z.object({
  uuid: z
    .string()
    .min(1)
    .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix — that fails to match). Never an integer id.'),
  description: z.string().min(1).optional().describe('New title — one short line; context goes in annotations.'),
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
  // The GTD UDAs. Validating the closed sets here turns what would be a raw
  // Taskwarrior CLI error into one that names the field and its accepted values.
  context: z
    .string()
    .nullable()
    .optional()
    .describe('GTD context, e.g. "@computer"; null clears it.'),
  energy: z
    .enum(ENERGY_VALUES)
    .nullable()
    .optional()
    .describe(`Energy required — one of ${quoted(ENERGY_VALUES)}; null clears it.`),
  brainpower: z
    .enum(BRAINPOWER_VALUES)
    .nullable()
    .optional()
    .describe(`Brainpower required — one of ${quoted(BRAINPOWER_VALUES)}; null clears it.`),
  estimate: z
    .number()
    .nullable()
    .optional()
    .describe('Time estimate in minutes; null clears it.'),
  waitingon: z
    .string()
    .nullable()
    .optional()
    .describe('Who the task is blocked on; requires the task to end up tagged "waiting"; null clears it.'),
  gtdnote: z
    .string()
    .nullable()
    .optional()
    .describe('Free-text note; null clears it.'),
  gtdparent: z
    .string()
    .nullable()
    .optional()
    .describe('Uuid of a parent task (gtdparent, not the reserved `parent`); null clears it.'),
  flowstage: z
    .enum(FLOW_STAGES)
    .nullable()
    .optional()
    .describe(`Coding-work flow stage — one of ${quoted(FLOW_STAGES)}; null clears it.`),
});

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ModifyTaskTool {
  name = 'modify_task';

  description = `
Modify an existing Taskwarrior task — set or clear its attributes and add/remove tags in one call.

Parameters:
  - uuid: The task uuid (full UUID or a leading prefix — Taskwarrior matches the START of the uuid, so a last-4 SUFFIX does not resolve). Never an integer id — those are relative and shift. (required)
  - description: New title. ${TITLE_RULE}
  - project: Project name to file it under. Pass null (or "") to clear the project. Assigning a new project name creates that project implicitly.
  - priority: One of "H", "M", "L". Pass null to clear the priority.
  - due: A due date Taskwarrior understands (ISO-8601 or a synonym like "eod", "friday"). Pass null to clear it.
  - wait: A wait date (task is hidden until then). Pass null to clear it.
  - tags: The COMPLETE desired tag set, without leading "+" — this REPLACES every existing tag (pass [] to clear them all). Use it when you know the final set; use addTags/removeTags to adjust without knowing it.
  - addTags: Tags to add, without the leading "+".
  - removeTags: Tags to remove, without the leading "-".

The GTD user-defined attributes, named exactly as list_tasks reports them. Pass null to clear any of them:
  - context: The GTD context, e.g. "@computer".
  - energy: Energy required — one of ${quoted(ENERGY_VALUES)}.
  - brainpower: Brainpower required — one of ${quoted(BRAINPOWER_VALUES)}.
  - estimate: Time estimate in minutes (a number).
  - waitingon: Who the task is blocked on. Only valid on a task that ends the call tagged "waiting" — pass the tag in the same call if it isn't already there; a call that names a blocker while the task is (or ends up) outside that bucket is rejected. Leaving the bucket clears it automatically.
  - gtdnote: A free-text note.
  - gtdparent: The uuid of a parent task (NOT "parent", which is a reserved Taskwarrior attribute).
  - flowstage: The coding-work flow stage — one of ${quoted(FLOW_STAGES)}, in flow order (list_flow_stages returns the same list). Setting it here changes nothing else about the task; set_flowstage also moves the task to the bucket the stage implies.

Only the fields you pass are changed; omitted fields are left untouched. At least one change must be supplied — a call that carries no recognized change is rejected rather than silently doing nothing (which is also what a misspelled parameter name looks like, since unknown parameters are dropped during validation).

Returns:
  - JSON object of the modified task, or null if it could not be read back.
  `.trim();

  inputSchema = MODIFY_TASK_SCHEMA;

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute(input) {
    const { uuid, ...spec } = input;
    this.#assertHasChanges(uuid, spec);
    const task = await this.tasks.modify(uuid, spec);
    return present(this.tasks.titleAdvisory(stripId(task), spec.description));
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
