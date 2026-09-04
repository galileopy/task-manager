// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Removing and replacing an annotation, over BOTH transports.
//
// Gap: nothing could remove an annotation — only add one — so reformatting
// existing annotations meant falling back to the CLI.
//
// The CLI's own `denotate` is a poor primitive to expose directly, as probed
// against a throwaway store:
//   - it matches a SUBSTRING and removes the FIRST annotation that contains it,
//     so denotating "abc" kills "xx-abc-xx" when that one was added earlier;
//   - a text matching nothing prints a notice and still exits 0, i.e. a silent
//     no-op that reads as success.
// Both are asserted below: the service must require an exact full-text match and
// must refuse rather than remove the wrong note or quietly do nothing.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { descriptionsOf } from './annotations.mjs';

describe('denotate', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  // --- the happy path -------------------------------------------------------

  it('removes the named annotation and leaves the others', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'drop one annotation' });
    await ctx.mcp.annotateTask(uuid, 'https://linear.app/x/issue/SA-1');
    await ctx.mcp.annotateTask(uuid, 'repo:api-utilities');

    const modified = await ctx.mcp.denotateTask({ uuid, note: 'https://linear.app/x/issue/SA-1' });
    assert.deepEqual(descriptionsOf(modified), ['repo:api-utilities']);
  });

  it('removes the only annotation, leaving none', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'drop the only annotation' });
    await ctx.mcp.annotateTask(uuid, 'the sole note');

    const modified = await ctx.mcp.denotateTask({ uuid, note: 'the sole note' });
    assert.deepEqual(descriptionsOf(modified), []);
  });

  it('replaces an annotation in one call when replaceWith is given', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'reformat an annotation' });
    await ctx.mcp.annotateTask(uuid, 'https://linear.app/x/issue/SA-1');
    await ctx.mcp.annotateTask(uuid, 'repo:api-utilities');

    const modified = await ctx.mcp.denotateTask({
      uuid,
      note: 'https://linear.app/x/issue/SA-1',
      replaceWith: '[SA-1](https://linear.app/x/issue/SA-1)',
    });
    assert.deepEqual(
      [...descriptionsOf(modified)].sort(),
      ['[SA-1](https://linear.app/x/issue/SA-1)', 'repo:api-utilities'],
    );
  });

  // --- the two CLI hazards --------------------------------------------------

  it('rejects a note that matches no annotation rather than reporting success', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'no such annotation' });
    await ctx.mcp.annotateTask(uuid, 'the only note here');

    const res = await ctx.mcp.denotateTaskExpectingError({ uuid, note: 'never attached' });
    assert.equal(res.isError, true, 'the CLI exits 0 here — the service must not');
    // Naming the annotation proves the refusal came from the match check, not
    // from an unrelated failure such as the tool being absent.
    assert.match(res.text, /annotation/i);

    const [after] = await ctx.mcp.listTasks({ search: 'no such annotation' });
    assert.deepEqual(descriptionsOf(after), ['the only note here']);
  });

  it('rejects a partial match instead of removing the annotation containing it', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'partial match guard' });
    await ctx.mcp.annotateTask(uuid, 'repo:api-utilities');

    const res = await ctx.mcp.denotateTaskExpectingError({ uuid, note: 'api-util' });
    assert.equal(res.isError, true, 'a substring must not resolve to the containing annotation');
    assert.match(res.text, /annotation/i);

    const [after] = await ctx.mcp.listTasks({ search: 'partial match guard' });
    assert.deepEqual(descriptionsOf(after), ['repo:api-utilities'], 'nothing may be removed');
  });

  // The trap the CLI walks into: an EARLIER annotation contains the target as a
  // substring, so `denotate abc` removes "see xx-abc-xx for context" instead of
  // the annotation that IS "abc". The service refuses rather than guess, and
  // names the shadowing annotation so the caller can disambiguate.
  it('refuses when an earlier annotation contains the exact target, leaving both', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'substring shadowing' });
    await ctx.mcp.annotateTask(uuid, 'see xx-abc-xx for context');
    await ctx.mcp.annotateTask(uuid, 'abc');

    const res = await ctx.mcp.denotateTaskExpectingError({ uuid, note: 'abc' });
    assert.equal(res.isError, true);
    assert.match(res.text, /see xx-abc-xx for context/, 'names the shadowing annotation');

    const [after] = await ctx.mcp.listTasks({ search: 'substring shadowing' });
    assert.deepEqual(
      [...descriptionsOf(after)].sort(),
      ['abc', 'see xx-abc-xx for context'],
      'neither annotation may be removed',
    );
  });

  // --- REST parity ----------------------------------------------------------

  it('removes an annotation through the REST transport', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'rest denotate' });
    await ctx.mcp.annotateTask(uuid, 'first note');
    await ctx.mcp.annotateTask(uuid, 'second note');

    const res = await ctx.api.denotate(uuid, { note: 'first note' });
    assert.equal(res.status, 200);
    // The /api/v1 record carries no TW annotations, so re-read them.
    const [tw] = await ctx.mcp.listTasks({ search: 'rest denotate', status: 'all' });
    assert.deepEqual(descriptionsOf(tw), ['second note']);
  });

  it('replaces an annotation through the REST transport', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'rest replace' });
    await ctx.mcp.annotateTask(uuid, 'plain url');

    const res = await ctx.api.denotate(uuid, { note: 'plain url', replaceWith: 'a markdown link' });
    assert.equal(res.status, 200);
    const [tw] = await ctx.mcp.listTasks({ search: 'rest replace', status: 'all' });
    assert.deepEqual(descriptionsOf(tw), ['a markdown link']);
  });

  it('reports a no-match through the REST transport as a client error', async () => {
    const { uuid } = await ctx.mcp.addTask({ description: 'rest no match' });
    await ctx.mcp.annotateTask(uuid, 'the only note');

    const res = await ctx.api.denotate(uuid, { note: 'not attached' });
    assert.equal(res.status, 400);
  });
});
