// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class DenotateTaskTool {
  name = 'denotate_task';

  description = `
Remove an annotation from a Taskwarrior task, or replace its text.

Parameters:
  - uuid: The task uuid (full UUID or a leading prefix — Taskwarrior matches the START of the uuid, so a last-4 SUFFIX does not resolve). Never an integer id — those are relative and shift. (required)
  - note: The FULL text of the annotation to remove, matched exactly — not a substring. Read it from the task's annotations first (list_tasks returns them). (required)
  - replaceWith: New annotation text. When given, the annotation is removed and this is added in one call.

Matching is exact and unambiguous by design: a note matching nothing is an error rather than a silent no-op, and if some other annotation contains your text the call is refused rather than removing the wrong one.

Note: Taskwarrior cannot edit an annotation in place, so replaceWith gives the replacement a new timestamp and moves it to the end of the list.

Returns:
  - JSON object of the modified task, or null if it could not be read back.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .min(1)
      .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix — that fails to match). Never an integer id.'),
    note: z
      .string()
      .min(1)
      .describe('Full text of the annotation to remove, matched exactly (not a substring).'),
    replaceWith: z
      .string()
      .min(1)
      .optional()
      .describe('New annotation text; when given, replaces the removed one in the same call.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid, note, replaceWith }) {
    const task = replaceWith === undefined
      ? await this.tasks.denotate(uuid, note)
      : await this.tasks.replaceAnnotation(uuid, note, replaceWith);
    return present(stripId(task));
  }
}
