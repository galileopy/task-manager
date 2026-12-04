// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// A bare URL in an annotation renders as a link. Prose punctuation that follows
// the URL — a closing parenthesis, a full stop — belongs to the sentence, not to
// the href; a parenthesis the URL itself opened stays in it. Only web and
// claude:// session links become anchors; javascript: and data: never do.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

describe('annotation autolinks', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const annotateAndRender = async (note) => {
    const { uuid } = await ctx.mcp.addTask({ description: 'linked', tags: ['next'] });
    await ctx.mcp.annotateTask(uuid, note);
    const res = await ctx.api.dashboard();
    const row = res.body.states.next.find((t) => t.uuid === uuid);
    return row.annotations[0];
  };

  const listHrefs = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);

  it('leaves a closing parenthesis and full stop after the URL out of the href', async () => {
    const html = await annotateAndRender('thread (https://example.com/archives/p123). Target');

    assert.deepEqual(listHrefs(html), ['https://example.com/archives/p123']);
    assert.match(html, /<\/a>\)\. Target$/);
  });

  for (const trailer of ['.', ',', ';', ':', '!', '?']) {
    it(`leaves a trailing "${trailer}" out of the href`, async () => {
      const html = await annotateAndRender(`see https://example.com/a${trailer}`);

      assert.deepEqual(listHrefs(html), ['https://example.com/a']);
    });
  }

  it('keeps a parenthesis the URL itself balances', async () => {
    const html = await annotateAndRender('https://en.wikipedia.org/wiki/Foo_(bar)');

    assert.deepEqual(listHrefs(html), ['https://en.wikipedia.org/wiki/Foo_(bar)']);
  });

  it('ends the URL at a closing angle bracket', async () => {
    const html = await annotateAndRender('see <https://example.com/a>.');

    assert.deepEqual(listHrefs(html), ['https://example.com/a']);
    assert.match(html, /<\/a>&gt;\.$/);
  });

  it('keeps a full stop inside the URL', async () => {
    const html = await annotateAndRender('https://example.com/v1.2/notes');

    assert.deepEqual(listHrefs(html), ['https://example.com/v1.2/notes']);
  });

  it('links a bare claude:// session URL', async () => {
    const html = await annotateAndRender(
      'session: SA-1 · review · Brief -> claude://claude.ai/epitaxy/local_abc123.',
    );

    assert.deepEqual(listHrefs(html), ['claude://claude.ai/epitaxy/local_abc123']);
  });

  it('links a claude:// URL written as [text](url)', async () => {
    const html = await annotateAndRender('[review session](claude://claude.ai/epitaxy/local_abc123)');

    assert.deepEqual(listHrefs(html), ['claude://claude.ai/epitaxy/local_abc123']);
    assert.match(html, />review session<\/a>$/);
  });

  it('opens web links, bare and [text](url), in a new tab', async () => {
    const html = await annotateAndRender('[MR](https://example.com/mr/1) and https://example.com/a');

    const anchors = html.match(/<a [^>]*>/g);
    assert.equal(anchors.length, 2);
    for (const anchor of anchors) {
      assert.match(anchor, / target="_blank"/);
      assert.match(anchor, / rel="noopener noreferrer"/);
    }
  });

  it('opens a claude:// session link in place, since the app handles it, not a tab', async () => {
    const html = await annotateAndRender('claude://claude.ai/epitaxy/local_abc123');

    assert.doesNotMatch(html, /target=/);
  });

  for (const scheme of ['javascript', 'data']) {
    it(`does not link a ${scheme}: URL`, async () => {
      const html = await annotateAndRender(`[x](${scheme}://alert(1)) ${scheme}://alert(1)`);

      assert.deepEqual(listHrefs(html), []);
    });
  }
});
