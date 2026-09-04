// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// We require Taskwarrior rather than shipping it (decision on 9af05d6c: the app
// is a layer around Taskwarrior, not a distributor of it). That makes a missing
// binary an install error, and it has to read like one.
//
// What it read like before: nothing checked at boot. The server located the
// store, saw a taskrc and a data dir, and listened — then every request failed
// with `spawn /usr/local/bin/task ENOENT`, which names neither Taskwarrior nor
// how to install it. The app looked up while nothing worked. A dependency we
// require is worth exactly one clear sentence at startup.
//
// The store guard next door (assertStoreReady) already works this way; this is
// the same idea one layer down — the store is only reachable if the binary that
// reads it exists.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TaskService } from '../../mcp/services/TaskService.mjs';
import { assertTaskwarriorInstalled, TASKWARRIOR_INSTALL_HINT } from '../../mcp/config.mjs';

describe('Taskwarrior is a required dependency', () => {
  const missing = () => new TaskService({ taskBin: '/nonexistent/task', taskrc: '/dev/null' });

  it('reports the installed version when the binary is there', async () => {
    const version = await new TaskService().version();
    assert.match(version, /^\d+\.\d+/, 'a version string, not the raw --version banner');
  });

  it('rejects with a named error when the binary is missing', async () => {
    await assert.rejects(() => missing().version(), (err) => {
      assert.equal(err.code, 'TASKWARRIOR_MISSING', 'a code callers can branch on');
      return true;
    });
  });

  it('names the binary it looked for and how to install it', async () => {
    await assert.rejects(() => assertTaskwarriorInstalled(missing()), (err) => {
      assert.match(err.message, /nonexistent\/task/, 'says which path it tried');
      assert.match(err.message, /brew install task/, 'says how to fix it');
      return true;
    });
  });

  it('passes silently when Taskwarrior is installed', async () => {
    const version = await assertTaskwarriorInstalled(new TaskService());
    assert.match(version, /^\d+\.\d+/);
  });

  // The hint is spelled once and shared: `pnpm run setup` and the server boot guard
  // both print it, so they cannot drift into giving different advice.
  it('spells the install hint once, for every caller', () => {
    assert.match(TASKWARRIOR_INSTALL_HINT, /brew install task/);
    assert.match(TASKWARRIOR_INSTALL_HINT, /apt install taskwarrior/);
    assert.match(TASKWARRIOR_INSTALL_HINT, /TASK_BIN/, 'mentions the escape hatch');
  });
});
