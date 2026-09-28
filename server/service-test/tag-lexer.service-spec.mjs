// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Tags that Taskwarrior's lexer misreads. Probed on 3.4.2, 2026-09-28:
//
// - A `tags:` value's FIRST element is evaluated as a DOM expression. When its
//   leading identifier is an attribute name — a UDA or a built-in column — it is
//   substituted: `tags:energy` stores "medium" (the UDA's default), `tags:flowstage`
//   stores nothing, and `tags:flowstage-breadcrumb-001` stores "-breadcrumb-001"
//   (task d6fc5ef2). Every later element is literal, and an identifier that is
//   not a column (`foo-1`) is literal in any position.
// - The `+tag` filter is parsed as an expression, so `+flowstage-breadcrumb-001`
//   fails with "Cannot subtract from a Boolean value" (task d18d380b); the
//   `tags.word:` modifier splits on hyphens, so it is not exact either.
//
// So the service leads the `tags:` value with a literal tag, and applies the
// tag list filter itself. Both transports are covered; the REST list route
// already filtered in-process, the MCP list did not.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

const RISKY = 'flowstage-breadcrumb-001';

describe('tags the Taskwarrior lexer misreads', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const tagsOf = async (uuid) => [...(await ctx.mcp.getTask({ uuid }))[0].tags].sort();

  describe('writing', () => {
    it('add_task stores an attribute-led tag as given', async () => {
      const { uuid } = await ctx.mcp.addTask({ description: 'add risky', tags: [RISKY] });

      assert.deepEqual(await tagsOf(uuid), [RISKY]);
    });

    it('add_task stores a tag that IS an attribute name, not its value', async () => {
      const { uuid } = await ctx.mcp.addTask({ description: 'add energy', tags: ['energy'] });

      assert.deepEqual(await tagsOf(uuid), ['energy']);
    });

    it('modify_task replacing the set with one attribute-led tag stores it', async () => {
      const { uuid } = await ctx.mcp.addTask({ description: 'modify risky', tags: ['next'] });

      await ctx.mcp.modifyTask({ uuid, tags: [RISKY] });

      assert.deepEqual(await tagsOf(uuid), [RISKY]);
    });

    it('a mixed set stores every tag whatever the order given', async () => {
      const { uuid } = await ctx.mcp.addTask({ description: 'mixed', tags: [RISKY, 'next', 'project-x'] });

      assert.deepEqual(await tagsOf(uuid), [RISKY, 'next', 'project-x']);
    });

    it('REST PATCH tags stores an attribute-led tag', async () => {
      const { uuid } = await ctx.mcp.addTask({ description: 'patch risky', tags: ['next'] });

      const res = await ctx.api.patchTask(uuid, { tags: ['next', 'due-2'] });

      assert.equal(res.status, 200);
      assert.deepEqual(await tagsOf(uuid), ['due-2', 'next']);
    });

    // start_task unparks through a full-set `tags:` write — the call that
    // mangled the tag in the field.
    it('start_task keeps an attribute-led topic tag while unparking', async () => {
      const { uuid } = await ctx.mcp.addTask({ description: 'start risky', tags: ['in', RISKY] });

      await ctx.mcp.startTask(uuid);

      assert.deepEqual(await tagsOf(uuid), [RISKY, 'next']);
    });
  });

  describe('filtering', () => {
    const seed = async () => {
      const { uuid: risky } = await ctx.mcp.addTask({ description: 'has risky', tags: ['next', RISKY] });
      const { uuid: near } = await ctx.mcp.addTask({ description: 'near miss', tags: ['next', `${RISKY}1`] });
      await ctx.mcp.addTask({ description: 'plain next', tags: ['next'] });
      return { risky, near };
    };

    it('MCP list_tasks by an attribute-led tag answers exactly that tag', async () => {
      const { risky } = await seed();

      const rows = await ctx.mcp.listTasks({ tag: RISKY });

      assert.deepEqual(rows.map((t) => t.uuid), [risky]);
    });

    it('REST GET /tasks?tag= answers the same', async () => {
      const { risky } = await seed();

      const res = await ctx.api.listTasks({ tag: RISKY });

      assert.equal(res.status, 200);
      assert.deepEqual(res.body.map((t) => t.id), [risky]);
    });

    it('a tag filter is an exact match, not a word or prefix match', async () => {
      await seed();

      const rows = await ctx.mcp.listTasks({ tag: 'next' });

      assert.equal(rows.length, 3);
      assert.deepEqual(await ctx.mcp.listTasks({ tag: 'breadcrumb' }), []);
    });

    it('preview_bulk_modify honours the tag filter too', async () => {
      const { risky } = await seed();

      const viaMcp = await ctx.mcp.previewBulkModify({ tag: RISKY });
      const viaRest = (await ctx.api.bulkPreview({ tag: RISKY })).body;

      assert.deepEqual(viaMcp.map((t) => t.uuid), [risky]);
      assert.deepEqual(viaRest.map((t) => t.uuid), [risky]);
    });
  });
});
