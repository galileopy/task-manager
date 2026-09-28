// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The task plugin's capture aliases (scripts/aliases.sh) hand their text to
// `task add` unquoted by design, so every colon word in a capture is exposed
// to attribute parsing: `in fix the project:sensorchat timeout bug` stored the
// description "fix the timeout bug" with the project set, silently (task
// ddac948c). The `--` separator is the only guard (see text-parsing spec for
// the service's own use of it); these pin that the aliases carry it.
//
// Runs the real aliases in a real bash against the disposable store, the way
// a shell would: `TASKRC` points `task` at the scratch taskrc.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './service-test.config.mjs';
import { createTestStore } from './test-store.mjs';

const execFileAsync = promisify(execFile);
const ALIASES = fileURLToPath(new URL('../../.claude-plugins/plugins/task/scripts/aliases.sh', import.meta.url));

describe('the task plugin capture aliases', () => {
  let store;
  before(async () => {
    store = await createTestStore({ taskBin: loadConfig().taskBin });
  });
  beforeEach(() => store.reset());
  after(() => store.destroy());

  // A shell line as a user would type it, with the aliases sourced. The line
  // is eval'd so bash parses it AFTER the aliases exist — an alias is expanded
  // at parse time, and `in` is otherwise a reserved word.
  const shell = (line) =>
    execFileAsync('bash', ['-c', `shopt -s expand_aliases; source "${ALIASES}"; eval "$1"`, '_', line], {
      env: { ...process.env, TASKRC: store.taskrc },
    });

  const exported = async (status) =>
    JSON.parse(await store.seed(['rc.json.array=on', `status:${status}`, 'export']));
  const pending = () => exported('pending');
  const waiting = () => exported('waiting');

  it('`in` keeps a project:x word as text', async () => {
    await shell('in fix the project:sensorchat timeout bug');

    const [task] = await pending();
    assert.equal(task.description, 'fix the project:sensorchat timeout bug');
    assert.equal(task.project, undefined);
    assert.deepEqual(task.tags, ['in']);
  });

  it('`in` with a lone attr:value word creates the task rather than nothing', async () => {
    await shell('in due:tomorrow');

    const [task] = await pending();
    assert.equal(task.description, 'due:tomorrow');
    assert.equal(task.due, undefined);
  });

  it('`tick` keeps its date and treats the rest as text', async () => {
    await shell('tick 2099-01-01 call project:legal back');

    const [task] = await waiting();
    assert.equal(task.description, 'call project:legal back');
    assert.equal(task.project, undefined);
    // Stored in UTC, so local midnight may land on the 31st — assert the year.
    assert.match(task.wait ?? '', /^209[89]/);
  });

  it('`think` keeps a priority:H word as text', async () => {
    await shell('think priority:H for the offsite');

    const [task] = await waiting();
    assert.equal(task.description, 'priority:H for the offsite');
    assert.equal(task.priority, undefined);
  });
});
