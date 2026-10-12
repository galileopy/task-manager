// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The `instructions` string the MCP server announces at initialize. It is the
// only guidance a client outside this repo ever sees (CLAUDE.md is not sent
// over the wire), so it has to describe the flow the tools serve and place
// every registered tool in it — a tool the text does not name is one a session
// has to guess the use of. The flow stages are the user's, configured per
// store, so the text names none of them: it states the rule a stage files by
// and points at list_flow_stages for the list. The bulk limit comes from the
// service's own export, so it cannot drift. A dispatched worker is handed
// nothing but a task uuid, so the Flow section and its protocol must carry the
// whole contract for working one.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { BULK_MODIFY_LIMIT } from '../../mcp/services/TaskService.mjs';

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

  it('state how a stage files a task, and send the reader to list_flow_stages for the stages', () => {
    const flow = sectionOf(text, 'Flow');

    assert.ok(flow.includes('list_flow_stages'));
    assertInOrder(flow, ['waits on someone → waiting', 'waits on no one → next', 'last stage → completes']);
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
    assert.ok(flow.includes('set_flowstage to the last stage'), 'closing is a stage move');
    assert.match(flow, /complete_task[^.]*\bcloses\b/, 'complete_task closes a flow task at the closing stage too');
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
      'set_flowstage to the stage after yours',
      'The last stage is set by the owner',
    ]);
    assert.ok(protocol.includes('`result:`'), 'the hand-off leaves a result note');
  });

  it('steer the GTD moves away from flow tasks in their own tool descriptions', async () => {
    const tools = await ctx.mcp.listToolSchemas();
    const described = (name) => tools.find((t) => t.name === name).description;

    for (const gtdMove of ['clarify_task', 'start_task']) {
      assert.match(described(gtdMove), /flow task/, `${gtdMove} warns off flow tasks`);
    }
    assert.match(described('complete_task'), /flow task[^.]*\bcloses\b/, 'complete_task says it closes a flow task');
    assert.doesNotMatch(described('complete_task'), /strands/);
    assert.ok(described('complete_task').includes('set_flowstage to that stage'));
  });

  it('state the bulk limit the service enforces', () => {
    assert.ok(text.includes(String(BULK_MODIFY_LIMIT)));
  });

  it('no longer point at the retired claude-tasks alias or a repo-local store', () => {
    assert.doesNotMatch(text, /claude-tasks/);
    assert.doesNotMatch(text, /local `\.task\/`/);
  });
});
