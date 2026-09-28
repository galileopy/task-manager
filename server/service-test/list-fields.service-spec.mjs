// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// `fields` on the bucket list tools. list_tasks, get_task and list_children
// project each row down to the fields named (uuid always kept), so a read
// stays small; list_tickler, list_inbox and list_reference did not take it —
// the call failed validation, and the retry without it returned every
// annotation of every row (task 6ad472f5). One shaping rule, every list.
//
// MCP-only, like list_tasks: the REST record routes answer a fixed record
// shape and have never taken a projection.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('fields on the bucket list tools', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const keysOf = (row) => Object.keys(row).sort();

  const cases = [
    {
      tool: 'list_tickler',
      seed: () => ctx.mcp.addTickler('parked', '2099-01-01'),
      read: (args) => ctx.mcp.listTickler(args),
    },
    {
      tool: 'list_inbox',
      seed: () => ctx.mcp.addTask({ description: 'captured', tags: ['in'] }),
      read: (args) => ctx.mcp.listInbox(args),
    },
    {
      tool: 'list_reference',
      seed: () => ctx.mcp.addTask({ description: 'card', tags: ['reference'] }),
      read: (args) => ctx.mcp.listReference(args),
    },
  ];

  for (const { tool, seed, read } of cases) {
    describe(tool, () => {
      it('projects each row down to the fields named, keeping uuid', async () => {
        const { uuid } = await seed();
        await ctx.mcp.annotateTask(uuid, 'a long note that a compact read must not carry');

        const rows = await read({ fields: ['description'] });

        assert.equal(rows.length, 1);
        assert.deepEqual(keysOf(rows[0]), ['description', 'uuid']);
      });

      it('answers the full row without fields', async () => {
        await seed();

        const [row] = await read({});

        assert.ok(row.tags, 'tags present');
        assert.ok(row.entry, 'entry present');
      });
    });
  }
});
