// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class AnnotateTaskTool {
  name = 'annotate_task';

  description = `
Add an annotation (a note) to a Taskwarrior task.

Parameters:
  - uuid: The task uuid (full UUID or a leading prefix — Taskwarrior matches the START of the uuid, so a last-4 SUFFIX does not resolve). Never an integer id — those are relative and shift.
  - note: The annotation text to attach (e.g. a Linear URL or "repo:api-utilities").

Returns:
  - JSON object of the annotated task, or null if it could not be read back.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .min(1)
      .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix — that fails to match). Never an integer id.'),
    note: z.string().min(1).describe('The annotation text to attach.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid, note }) {
    const task = await this.tasks.annotate(uuid, note);
    return present(stripId(task));
  }
}
