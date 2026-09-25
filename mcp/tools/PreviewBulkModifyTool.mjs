// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { present } from './present.mjs';
import { LIST_TASKS_SCHEMA } from './ListTasksTool.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class PreviewBulkModifyTool {
  name = 'preview_bulk_modify';

  description = `
Preview a bulk modify: list the tasks a filter matches, as { uuid, description } rows, without changing anything.

Step one of two. Show the rows, then pass the uuids you mean to change to bulk_modify_tasks — it takes that exact list, never a filter, so a task that starts matching later is not swept in.

Parameters (each behaves exactly as in list_tasks):
  - status, project, tag, search, gtdparent

Returns:
  - JSON array of { uuid, description } for every matched task, ranked by urgency.
  `.trim();

  inputSchema = LIST_TASKS_SCHEMA.pick({
    status: true,
    project: true,
    tag: true,
    search: true,
    gtdparent: true,
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute(filter) {
    return present(await this.tasks.bulkPreview(filter));
  }
}
