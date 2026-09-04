// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The service installer — one ServiceSpec, per-platform adapters that render the
// native unit. This is what makes the app relocatable: after moving the repo you
// run `pnpm service:install` and it regenerates a unit with the new paths,
// instead of hand-patching a plist.
//
// These tests pin the SPEC (paths + env derived from config, not disk layout)
// and the RENDER (each adapter reproduces the semantics the hand-written launchd
// plist had). They do not run launchctl/systemctl — installing a real service is
// out of a disposable test's reach, same reason the suite never boots the live
// service. `print` is the safe, testable seam.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildServiceSpec, DEFAULT_LABEL } from '../service/spec.mjs';
import { renderLaunchd } from '../service/adapters/launchd.mjs';
import { renderSystemd } from '../service/adapters/systemd.mjs';

const execFileAsync = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = resolve(HERE, '..');
const REPO_ROOT = resolve(SERVER_DIR, '..');
const SERVICE_BIN = join(SERVER_DIR, 'service', 'service.mjs');

// A fully-specified environment, so the spec is a pure function of it — no
// dependence on the developer's shell or the machine's real store.
const ENV = {
  TASKS_ROOT: '/srv/tasks',
  TASKS_APP_DATA: '/srv/appdata',
  TASK_BIN: '/opt/homebrew/bin/task',
  PORT: '1024',
  WORKBENCH_DIR: '/srv/workbench',
  NODE_BIN: '/usr/local/bin/node',
  SERVICE_PATH: '/opt/homebrew/bin:/usr/bin:/bin',
};

describe('service spec', () => {
  it('derives entry, working dir and env from configuration', () => {
    const spec = buildServiceSpec(ENV);

    assert.equal(spec.label, DEFAULT_LABEL);
    assert.equal(spec.node, '/usr/local/bin/node');
    assert.equal(spec.entry, join(REPO_ROOT, 'server', 'server.mjs'));
    assert.equal(spec.workingDir, join(REPO_ROOT, 'server'));
    assert.equal(spec.watch, true);
    assert.equal(spec.env.PORT, '1024');
    assert.equal(spec.env.TASK_BIN, '/opt/homebrew/bin/task');
    assert.equal(spec.env.TASKS_ROOT, '/srv/tasks');
    assert.equal(spec.env.TASKRC, '/srv/tasks/.taskrc');
    // Our app data dir is pinned into the unit too — the sparse launchd/systemd
    // env has no HOME/XDG to resolve it from at boot.
    assert.equal(spec.env.TASKS_APP_DATA, '/srv/appdata');
    assert.equal(spec.env.WORKBENCH_DIR, '/srv/workbench');
    assert.equal(spec.logs.out, join(REPO_ROOT, 'server', 'launchd.out.log'));
  });

  it('omits WORKBENCH_DIR when none is configured', () => {
    const { WORKBENCH_DIR, ...noWorkbench } = ENV;
    const spec = buildServiceSpec(noWorkbench);
    assert.equal('WORKBENCH_DIR' in spec.env, false);
  });

  it('lets SERVICE_LABEL override the default', () => {
    assert.equal(buildServiceSpec({ ...ENV, SERVICE_LABEL: 'com.example.tasks' }).label, 'com.example.tasks');
  });
});

describe('launchd adapter', () => {
  const plist = () => renderLaunchd(buildServiceSpec(ENV));

  it('renders a plist reproducing the hand-written unit semantics', () => {
    const out = plist();
    assert.match(out, /<key>Label<\/key>\s*<string>com\.galileo\.current-tasks<\/string>/);
    assert.match(out, /--watch/);
    assert.match(out, new RegExp(`<string>${join(REPO_ROOT, 'server', 'server.mjs')}</string>`));
    assert.match(out, new RegExp(`<key>WorkingDirectory</key>\\s*<string>${join(REPO_ROOT, 'server')}</string>`));
    assert.match(out, /<key>RunAtLoad<\/key>\s*<true\/>/);
    assert.match(out, /<key>KeepAlive<\/key>\s*<true\/>/);
  });

  it('renders every env var as a plist entry', () => {
    const out = plist();
    for (const [k, v] of [['PORT', '1024'], ['TASKS_ROOT', '/srv/tasks'], ['TASKRC', '/srv/tasks/.taskrc'], ['TASKS_APP_DATA', '/srv/appdata']]) {
      assert.match(out, new RegExp(`<key>${k}</key>\\s*<string>${v.replace(/\//g, '\\/')}</string>`));
    }
  });

  it('escapes XML metacharacters in values', () => {
    const out = renderLaunchd(buildServiceSpec({ ...ENV, SERVICE_LABEL: 'a&b<c' }));
    assert.match(out, /a&amp;b&lt;c/);
    assert.doesNotMatch(out, /a&b<c/);
  });
});

describe('systemd adapter', () => {
  const unit = () => renderSystemd(buildServiceSpec(ENV));

  it('renders a user unit with ExecStart, WorkingDirectory and env', () => {
    const out = unit();
    assert.match(out, new RegExp(`ExecStart=/usr/local/bin/node .*${join(REPO_ROOT, 'server', 'server.mjs')}`));
    assert.match(out, new RegExp(`WorkingDirectory=${join(REPO_ROOT, 'server')}`));
    assert.match(out, /Environment=PORT=1024/);
    assert.match(out, /Environment=TASKRC=\/srv\/tasks\/\.taskrc/);
    assert.match(out, /WantedBy=default\.target/);
  });
});

describe('service bin', () => {
  it('`print` renders the unit for this platform to stdout and writes nothing', async () => {
    const { stdout } = await execFileAsync(
      process.execPath,
      [SERVICE_BIN, 'print'],
      { encoding: 'utf8', env: { ...process.env, ...ENV } },
    );
    // On darwin that's a plist; on linux a systemd unit — either way it names the entry.
    assert.match(stdout, new RegExp(join(REPO_ROOT, 'server', 'server.mjs').replace(/\//g, '\\/')));
  });
});
