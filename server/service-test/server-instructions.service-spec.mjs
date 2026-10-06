// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The `instructions` string the MCP server announces at initialize. It is the
// only guidance a client outside this repo ever sees (CLAUDE.md is not sent
// over the wire), so it has to describe the flow the tools serve and place
// every registered tool in it — a tool the text does not name is one a session
// has to guess the use of. The facts it states (the stage order, the bucket
// each stage files into, the bulk limit) come from the service's own exports,
// so the text cannot drift from the behaviour. A dispatched worker is handed
// nothing but a task uuid, so the Flow section and its protocol must carry the
// whole contract for working one.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import {
  FLOW_STAGES,
  FLOW_STAGE_BUCKET,
  BULK_MODIFY_LIMIT,
} from '../../mcp/services/TaskService.mjs';

// The stage that closes a flow task, and the one a finished worker hands off to:
// read off the service's map so a rename of either moves the expectation too.
const CLOSING_STAGE = FLOW_STAGES.find((stage) => FLOW_STAGE_BUCKET[stage].completes);
const REVIEW_STAGE = FLOW_STAGES[FLOW_STAGES.indexOf(CLOSING_STAGE) - 1];

// The body under a top-level `# <heading>`, up to the next top-level heading.
function sectionOf(text, heading) {
  const start = text.indexOf(`# ${heading}`);
  assert.ok(start >= 0, `a "# ${heading}" section`);
  const end = text.indexOf('\n# ', start + 1);
  return text.slice(start, end < 0 ? undefined : end);
}

// Each needle's first position in haystack, asserted present and ascending.
function assertInOrder(haystack, needles) {
  const positions = needles.map((n) => haystack.indexOf(n));
  assert.ok(positions.every((p) => p >= 0), `every step named: ${needles.filter((_, i) => positions[i] < 0)}`);
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b), `in order: ${needles}`);
}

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
    assertInOrder(text, FLOW_STAGES.map((stage) => `\n  - ${stage} `));
    for (const stage of FLOW_STAGES) {
      const { bucket, waitingon } = FLOW_STAGE_BUCKET[stage];
      if (bucket) assert.match(text, new RegExp(`${stage} .*\\b${bucket}\\b`));
      if (waitingon) assert.match(text, new RegExp(`${stage} .*\\b${waitingon}\\b`));
    }
  });

  it('split the two use cases: GTD for the user\'s own tasks, Flow for dispatched coding work', () => {
    assertInOrder(text, ['\n# GTD', '\n# Flow']);
  });

  it('confine a flow task\'s moves to the flow tools, closing it at the closing stage', () => {
    const flow = sectionOf(text, 'Flow');

    for (const tool of ['set_flowstage', 'block_flow_task', 'unblock_flow_task', 'list_flow_tasks']) {
      assert.ok(flow.includes(tool), `Flow names ${tool}`);
    }
    for (const gtdMove of ['clarify_task', 'start_task']) {
      assert.ok(flow.includes(gtdMove), `Flow rules out ${gtdMove}`);
    }
    assert.ok(flow.includes(`set_flowstage ${CLOSING_STAGE}`), 'closing is a stage move');
    assert.match(flow, /complete_task[^.]*\bmerges\b/, 'complete_task closes a flow task at the closing stage too');
    assert.doesNotMatch(flow, /strands/, 'complete_task no longer strands a flow task');
  });

  it('give a worker handed only a uuid a protocol from reading the task to handing it off', () => {
    const protocol = sectionOf(text, 'Dispatched-task protocol');

    assertInOrder(protocol, [
      'get_task',
      '`ready:`',
      '`done:`',
      'gtdparent',
      'annotate_task',
      'block_flow_task',
      'unblock_flow_task',
      `set_flowstage ${REVIEW_STAGE}`,
      CLOSING_STAGE,
    ]);
    assert.ok(protocol.includes('`result:`'), 'the hand-off leaves a result note');
  });

  it('steer the GTD moves away from flow tasks in their own tool descriptions', async () => {
    const tools = await ctx.mcp.listToolSchemas();
    const described = (name) => tools.find((t) => t.name === name).description;

    for (const gtdMove of ['clarify_task', 'start_task']) {
      assert.match(described(gtdMove), /flow task/, `${gtdMove} warns off flow tasks`);
    }
    assert.match(described('complete_task'), /flow task[^.]*\bmerges\b/, 'complete_task says it merges a flow task');
    assert.doesNotMatch(described('complete_task'), /strands/);
    assert.ok(described('complete_task').includes(`set_flowstage "${CLOSING_STAGE}"`));
  });

  it('state the bulk limit the service enforces', () => {
    assert.ok(text.includes(String(BULK_MODIFY_LIMIT)));
  });

  it('no longer point at the retired claude-tasks alias or a repo-local store', () => {
    assert.doesNotMatch(text, /claude-tasks/);
    assert.doesNotMatch(text, /local `\.task\/`/);
  });
});
