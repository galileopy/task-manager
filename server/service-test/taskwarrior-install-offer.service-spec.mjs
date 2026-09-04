// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// setup detects a missing Taskwarrior and offers the platform package manager's
// install. Still a dependency, not a bundle: we never ship the binary, we run
// `brew install task` (or apt-get / dnf) on the user's say-so — `--install-taskwarrior`
// or a TTY "y". Without either, setup fails naming the exact command it would run.
//
// Driven as a child process with a fake `brew` on PATH, so the spec proves the
// offer, the flag and the argv without installing anything on this machine.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, readFile, writeFile, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickTaskwarriorInstaller } from '../../mcp/config.mjs';

const execFileAsync = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SETUP = resolve(HERE, '..', '..', 'mcp', 'setup.mjs');

describe('pickTaskwarriorInstaller', () => {
  it('prefers brew, then apt-get, then dnf, among the managers present', () => {
    assert.deepEqual(pickTaskwarriorInstaller(['dnf', 'apt-get', 'brew']), ['brew', 'install', 'task']);
    assert.deepEqual(pickTaskwarriorInstaller(['dnf', 'apt-get']), ['sudo', 'apt-get', 'install', '-y', 'taskwarrior']);
    assert.deepEqual(pickTaskwarriorInstaller(['dnf']), ['sudo', 'dnf', 'install', '-y', 'task']);
  });

  it('returns null when no known manager is present', () => {
    assert.equal(pickTaskwarriorInstaller([]), null);
    assert.equal(pickTaskwarriorInstaller(['pacman']), null);
  });
});

describe('setup with Taskwarrior missing', () => {
  let dir;
  let calls;
  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'tw-offer-'));
    calls = join(dir, 'brew-calls.log');
    // A `brew` that records its argv and installs nothing.
    await writeFile(join(dir, 'brew'), `#!/bin/sh\necho "$@" >> "${calls}"\n`, 'utf8');
    await chmod(join(dir, 'brew'), 0o755);
  });
  after(() => rm(dir, { recursive: true, force: true }));

  const run = (args = []) => execFileAsync(process.execPath, [SETUP, ...args], {
    env: {
      ...process.env,
      PATH: `${dir}:/usr/bin:/bin`, // our shim, plus the shells — no real brew/apt/dnf
      TASK_BIN: join(dir, 'no-such-task'),
      TASKS_ROOT: dir,
      TASKS_APP_DATA: join(dir, 'appdata'),
    },
  }).then(
    (r) => ({ code: 0, ...r }),
    (err) => ({ code: err.code, stdout: err.stdout, stderr: err.stderr }),
  );

  it('without consent: fails, names the command it would run and the flag that runs it', async () => {
    const { code, stderr } = await run();
    assert.equal(code, 1);
    assert.match(stderr, /brew install task/, 'names the exact command');
    assert.match(stderr, /--install-taskwarrior/, 'names the flag');
    await assert.rejects(readFile(calls), 'the shim must not have been run');
  });

  it('with --install-taskwarrior: runs the manager, then re-probes and reports honestly', async () => {
    const { code, stdout, stderr } = await run(['--install-taskwarrior']);
    assert.equal((await readFile(calls, 'utf8')).trim(), 'install task', 'ran the manager with the install argv');
    // Our shim installed nothing, so the re-probe must still fail — and say so
    // rather than continuing as if it had worked.
    assert.equal(code, 1);
    assert.match(stdout + stderr, /brew install task/);
    assert.match(stderr, /still/i, 'says the binary is still missing after the install ran');
  });
});
