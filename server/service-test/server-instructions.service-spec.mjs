// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The `instructions` string the MCP server announces at initialize. It is the
// only guidance a client outside this repo ever sees (CLAUDE.md is not sent
// over the wire), so it has to describe the flow the tools serve and place
// every registered tool in it — a tool the text does not name is one a session
// has to guess the use of. The facts it states (the stage order, the bucket
// each stage files into, the bulk limit) come from the service's own exports,
// so the text cannot drift from the behaviour.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import {
  FLOW_STAGES,
  FLOW_STAGE_BUCKET,
  BULK_MODIFY_LIMIT,
} from '../../mcp/services/TaskService.mjs';

describe('the MCP server instructions', () => {
  let ctx;
  let text;
  before(async () => {
    ctx = await createTestContext();
    text = ctx.mcp.serverInstructions();
  });
  after(() => ctx.close());

  it('name every registered tool', async () => {
    const tools = await ctx.mcp.listToolSchemas();

    const unnamed = tools.map((t) => t.name).filter((name) => !text.includes(name));
    assert.deepEqual(unnamed, []);
  });

  it('spell the flow stages in order, with the bucket each one files into', () => {
    const positions = FLOW_STAGES.map((stage) => text.indexOf(`${stage} `));

    assert.ok(positions.every((p) => p >= 0), `every stage named: ${positions}`);
    assert.deepEqual(positions, [...positions].sort((a, b) => a - b), 'stages in flow order');
    for (const stage of FLOW_STAGES) {
      const { bucket, waitingon } = FLOW_STAGE_BUCKET[stage];
      if (bucket) assert.match(text, new RegExp(`${stage} .*\\b${bucket}\\b`));
      if (waitingon) assert.match(text, new RegExp(`${stage} .*\\b${waitingon}\\b`));
    }
  });

  it('state the bulk limit the service enforces', () => {
    assert.ok(text.includes(String(BULK_MODIFY_LIMIT)));
  });

  it('no longer point at the retired claude-tasks alias or a repo-local store', () => {
    assert.doesNotMatch(text, /claude-tasks/);
    assert.doesNotMatch(text, /local `\.task\/`/);
  });
});
