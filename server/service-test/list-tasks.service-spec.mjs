// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// list_tasks read shaping — search, compact field-selection, and stable
// urgency-ranked pagination — driven against a live instance + real store.
//
// These three keep a broad listing from being unusable: `search` finds a task
// without dumping the whole list, `fields` trims each row so a big result stays
// under the token cap, and `offset` pages a deterministic order so a `limit`
// doesn't silently drop everything past the cutoff. REST parity for `search`
// is covered on GET /api/v1/tasks.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('list_tasks search / compact / pagination', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  it('search matches the description (case-insensitive)', async () => {
    await ctx.mcp.addTask({ description: 'buy oat milk', tags: ['next'] });
    await ctx.mcp.addTask({ description: 'renew passport', tags: ['next'] });

    const hits = await ctx.mcp.listTasks({ search: 'PASSPORT' });
    assert.equal(hits.length, 1);
    assert.equal(hits[0].description, 'renew passport');
  });

  it('search matches an annotation, not just the description', async () => {
    const created = await ctx.mcp.addTask({ description: 'plain title', tags: ['next'] });
    await ctx.mcp.annotateTask(created.uuid, 'see the quarterly report');

    const hits = await ctx.mcp.listTasks({ search: 'quarterly' });
    assert.equal(hits.length, 1);
    assert.equal(hits[0].uuid, created.uuid);
  });

  it('fields projects each task down to the chosen keys (uuid always kept)', async () => {
    await ctx.mcp.addTask({ description: 'compact me', project: 'demo', tags: ['next'] });

    const [row] = await ctx.mcp.listTasks({ fields: ['description', 'project'] });
    assert.deepEqual([...Object.keys(row)].sort(), ['description', 'project', 'uuid']);
  });

  it('limit + offset page a stable order with no overlap and no gaps', async () => {
    for (const d of ['alpha', 'bravo', 'charlie', 'delta']) {
      await ctx.mcp.addTask({ description: d, tags: ['next'] });
    }
    const page1 = await ctx.mcp.listTasks({ limit: 2 });
    const page2 = await ctx.mcp.listTasks({ limit: 2, offset: 2 });

    assert.equal(page1.length, 2);
    assert.equal(page2.length, 2);
    const uuids = [...page1, ...page2].map((t) => t.uuid);
    assert.equal(new Set(uuids).size, 4, 'pages must not overlap');
  });

  it('REST GET /api/v1/tasks supports search too', async () => {
    await ctx.mcp.addTask({ description: 'buy oat milk', tags: ['next'] });
    await ctx.mcp.addTask({ description: 'renew passport', tags: ['next'] });

    const res = await ctx.api.listTasks({ search: 'passport' });
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].title, 'renew passport');
  });
});
