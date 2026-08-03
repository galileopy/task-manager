// Naming a task that does not exist is the caller's mistake, not a server
// fault, so every write route must answer 404 — not 500.
//
// The two routes that happen to read the task before writing (PATCH, gtd/clarify)
// already did. Everything that goes straight to the CLI did not: `task <bad-uuid>
// <cmd>` exits non-zero with "No tasks specified.", which surfaced as a 500 whose
// body also leaked the full command line and the taskrc path. The service now
// recognises that failure and marks it with ERR_TASK_NOT_FOUND, which both
// transports map.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';

const ABSENT = '00000000-0000-0000-0000-000000000000';

describe('addressing a task that does not exist', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  const cases = [
    ['POST /tasks/:id/drop', () => ctx.api.drop(ABSENT)],
    ['PATCH /tasks/:id', () => ctx.api.patchTask(ABSENT, { status: 'next' })],
    ['POST /gtd/clarify', () => ctx.api.gtdClarify({ uuid: ABSENT, bucket: 'next' })],
    ['legacy POST /next', () => ctx.api.next(ABSENT)],
    ['legacy POST /someday', () => ctx.api.someday(ABSENT)],
    ['legacy POST /done', () => ctx.api.done(ABSENT)],
    ['legacy POST /start', () => ctx.api.start(ABSENT)],
    ['legacy POST /stop', () => ctx.api.stop(ABSENT)],
    ['legacy POST /annotate', () => ctx.api.annotate(ABSENT, 'a note')],
  ];

  for (const [name, run] of cases) {
    it(`${name} answers 404`, async () => {
      const res = await run();
      assert.equal(res.status, 404, `${name} should be 404, got ${res.status}`);
    });
  }

  // The 500 bodies embedded the whole `task` invocation, including the absolute
  // taskrc path. A not-found answer should say so and nothing more.
  it('the error body does not leak the command line or the taskrc path', async () => {
    const res = await ctx.api.next(ABSENT);
    const body = JSON.stringify(res.body);
    assert.equal(body.includes('taskrc'), false, `leaked taskrc: ${body}`);
    assert.equal(body.includes('Command failed'), false, `leaked argv: ${body}`);
  });

  it('the MCP surface reports it as an error rather than a silent no-op', async () => {
    const res = await ctx.mcp.modifyTaskExpectingError({ uuid: ABSENT, project: 'nowhere' });
    assert.equal(res.isError, true, 'flagged as an error');
  });

  // Guard rail: the not-found detection must key off the real failure, not
  // swallow every CLI error as a 404.
  it('a genuinely bad request is still a 400, not a 404', async () => {
    const t = await ctx.mcp.gtdCapture('present and correct');
    const res = await ctx.api.patchTask(t.uuid, { status: 'waiting' });
    assert.equal(res.status, 400, 'missing waitingOn is still a bad request');
  });
});
