// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class ListChildrenTool {
  name = 'list_children';

  description = `
List a reference card's child tasks — every task whose gtdparent is the card — in chain order, with the chain's progress.

A chain step's title opens with its place, "[n/N] " (e.g. "[03/35] …"), and the children are ordered by that number rather than by creation; children without a prefix come after the numbered ones. Completed children stay listed and count as done; deleted ones are left out. This is the same reading as the REST GET /tasks/:id/children route and the app's card page.

Parameters:
  - uuid: The card's uuid (full UUID or a leading prefix — Taskwarrior matches the START of the uuid, so a last-4 SUFFIX does not resolve). Never an integer id. (required)
  - fields: Array of field names to return for the card and each child (compact output, e.g. ["description","status"]). uuid is always included.

Returns:
  - JSON object { card, children, progress: { done, total } }. An unknown card is an error.
  `.trim();

  inputSchema = z.object({
    uuid: z
      .string()
      .min(1)
      .describe('Task uuid: full UUID or a leading prefix (NOT a last-4 suffix). Never an integer id.'),
    fields: z
      .array(z.string())
      .optional()
      .describe('Return only these fields per task (uuid always kept). Compact output.'),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuid, fields }) {
    const { card, children, progress } = await this.tasks.children(uuid, { fields });
    return present({ card: stripId(card), children: stripId(children), progress });
  }
}
