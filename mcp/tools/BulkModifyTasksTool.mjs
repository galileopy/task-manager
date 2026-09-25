// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { z } from 'zod';
import { present, stripId } from './present.mjs';
import { MODIFY_TASK_SCHEMA } from './ModifyTaskTool.mjs';
import { BULK_MODIFY_LIMIT } from '../services/TaskService.mjs';

/** @implements {import('../types/IServerTool.mjs').IServerTool} */
export class BulkModifyTasksTool {
  name = 'bulk_modify_tasks';

  description = `
Apply one change to many Taskwarrior tasks, addressed by uuid — step two after preview_bulk_modify.

Each uuid is modified on its own with every modify_task rule applied, so one refusal (e.g. adding "waiting" with no blocker) is reported against that uuid while the rest still go through.

Parameters:
  - uuids: The full uuids to change — normally the ones preview_bulk_modify returned. At most ${BULK_MODIFY_LIMIT}. (required)
  - Every change parameter of modify_task except uuid, with the same meaning. At least one is required.

Returns:
  - JSON array, one entry per distinct uuid in the order given: { uuid, ok: true, task } or { uuid, ok: false, error, code }.
  `.trim();

  inputSchema = MODIFY_TASK_SCHEMA.omit({ uuid: true }).extend({
    uuids: z
      .array(z.string().min(1))
      .describe(`Full task uuids to change (at most ${BULK_MODIFY_LIMIT}); normally from preview_bulk_modify.`),
  });

  constructor(tasks) {
    this.tasks = tasks;
  }

  async execute({ uuids, ...spec }) {
    this.#assertHasChanges(spec);
    const results = await this.tasks.bulkModify(uuids, spec);
    return present(results.map((r) => (r.ok ? { ...r, task: stripId(r.task) } : r)));
  }

  // Same reason as modify_task's guard: a misspelled change param is dropped
  // by validation, so this is what it looks like. Named off the schema so the
  // list can't go stale.
  #assertHasChanges(spec) {
    if (Object.keys(spec).length > 0) return;
    const accepted = Object.keys(this.inputSchema.shape)
      .filter((key) => key !== 'uuids')
      .join(', ');
    throw new Error(
      `${this.name}: no changes supplied. Pass at least one of ${accepted} `
      + `(a misspelled parameter name is dropped during validation and looks like this).`,
    );
  }
}
