// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Modifying a RECURRING task instance, on both transports.
//
// Taskwarrior asks a second question when the target is part of a recurring
// series — "modify all pending recurrences of this same task?" — which
// `rc.confirmation=off` does NOT cover. Unanswered, the CLI blocks on stdin
// forever and the request never returns. The service answers it non-
// interactively and scopes the write to the single instance addressed, leaving
// its siblings and the template alone.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

// A wedged `task` process would hang the whole suite; fail the test instead.
const CALL_TIMEOUT_MS = 15_000;

function withinTimeout(promise, label) {
  let timer;
  const timeout = new Promise((_res, rej) => {
    timer = setTimeout(() => rej(new Error(`${label} did not return within ${CALL_TIMEOUT_MS}ms`)), CALL_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

describe('modifying a recurring task instance', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  // A weekly series whose first due date is in the past, so Taskwarrior
  // generates several pending instances up to today.
  async function seedRecurringSeries() {
    await ctx.seed(['add', 'recur:P7D', 'due:now-21days', '--', 'weekly ritual']);
    await ctx.seed(['list']); // generation happens on read
    const pending = await ctx.mcp.listTasks({ status: 'pending' });
    const instances = pending
      .filter((t) => t.description === 'weekly ritual')
      .sort((a, b) => String(a.due).localeCompare(String(b.due)));
    assert.ok(instances.length >= 2, `expected ≥2 generated instances, got ${instances.length}`);
    return instances;
  }

  // Re-read the store and index the pending tasks by uuid, so an assertion can
  // name the instance it means.
  async function pendingByUuid() {
    const pending = await ctx.mcp.listTasks({ status: 'pending' });
    return (uuid) => pending.find((t) => t.uuid === uuid);
  }

  it('modifies only the addressed instance (MCP)', async () => {
    const [first, second] = await seedRecurringSeries();

    await withinTimeout(
      ctx.mcp.modifyTask({ uuid: second.uuid, priority: 'H' }),
      'modify_task on a recurring instance',
    );

    const byUuid = await pendingByUuid();
    assert.equal(byUuid(second.uuid).priority, 'H', 'addressed instance changed');
    assert.equal(byUuid(first.uuid).priority ?? null, null, 'sibling instance untouched');
  });

  it('modifies only the addressed instance (REST)', async () => {
    const [first, second] = await seedRecurringSeries();

    const res = await withinTimeout(
      ctx.api.patchTask(second.uuid, { priority: 'high' }),
      'PATCH /api/v1/tasks/:id on a recurring instance',
    );
    assert.equal(res.status, 200);

    const byUuid = await pendingByUuid();
    assert.equal(byUuid(second.uuid).priority, 'H', 'addressed instance changed');
    assert.equal(byUuid(first.uuid).priority ?? null, null, 'sibling instance untouched');
  });

  it('adds a tag to one instance without tagging the series (MCP)', async () => {
    const [first, second] = await seedRecurringSeries();

    await withinTimeout(
      ctx.mcp.modifyTask({ uuid: second.uuid, addTags: ['focus'] }),
      'modify_task addTags on a recurring instance',
    );

    const byUuid = await pendingByUuid();
    assert.ok((byUuid(second.uuid).tags || []).includes('focus'), 'addressed instance tagged');
    assert.ok(!(byUuid(first.uuid).tags || []).includes('focus'), 'sibling instance untagged');
  });
});
