// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Where the app finds its data — resolved from configuration, never from where
// the repo happens to sit on disk.
//
// Two data homes, resolved independently:
//   - the TASKWARRIOR STORE (taskrc + .task data dir), which is the dependency's
//     data — we point at it, and on the default it is ~/.taskrc + ~/.task;
//   - our own APP DATA (the sidecar + logs), which is OUR state and must never
//     live inside Taskwarrior's data dir.
//
// The defect the store half pins: both entrypoints used to derive the data root
// as `resolve(HERE, '../..')` ("my parent's parent is the tasks repo"), so moving
// or cloning the checkout silently repointed the taskrc and the sidecar. A
// missing sidecar reads as "fresh store" by design, which made a wrong root look
// like a working app with empty settings and no event history.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveStore, assertStoreReady } from '../../mcp/config.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const WORKSPACE = resolve(HERE, '..', '..');

describe('store config resolution', () => {
  let dir;
  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'tasks-config-'));
  });
  after(() => rm(dir, { recursive: true, force: true }));

  it('derives the Taskwarrior store paths from TASKS_ROOT', () => {
    const store = resolveStore({ TASKS_ROOT: '/srv/tasks', HOME: '/home/g' });
    assert.equal(store.tasksRoot, '/srv/tasks');
    assert.equal(store.taskrc, '/srv/tasks/.taskrc');
    assert.equal(store.dataDir, '/srv/tasks/.task');
  });

  it('falls back to XDG_DATA_HOME, then to $HOME (the Taskwarrior default store)', () => {
    const xdg = resolveStore({ XDG_DATA_HOME: '/x/data', HOME: '/home/g' });
    assert.equal(xdg.tasksRoot, '/x/data/tasks');
    assert.equal(xdg.rootSource, 'XDG_DATA_HOME');

    // With only HOME, the root is HOME itself, so the taskrc and data dir land
    // on Taskwarrior's own defaults (~/.taskrc, ~/.task) — a bare `task` and the
    // app read the same store.
    const home = resolveStore({ HOME: '/home/g' });
    assert.equal(home.tasksRoot, '/home/g');
    assert.equal(home.rootSource, 'HOME');
    assert.equal(home.taskrc, '/home/g/.taskrc');
    assert.equal(home.dataDir, '/home/g/.task');
  });

  // Our own state (sidecar, logs) is resolved on its own precedence and never
  // sits inside Taskwarrior's data dir — Taskwarrior is a dependency we wrap, not
  // a place we store our things.
  it('resolves the app data dir independently of the Taskwarrior store', () => {
    const explicit = resolveStore({ TASKS_ROOT: '/srv/tasks', HOME: '/home/g', TASKS_APP_DATA: '/var/app' });
    assert.equal(explicit.appDataDir, '/var/app');
    assert.equal(explicit.appDataSource, 'TASKS_APP_DATA');
    assert.equal(explicit.sidecarPath, '/var/app/gtd-sidecar.json');
    assert.equal(explicit.logsDir, '/var/app/logs');
    assert.equal(explicit.dataDir, '/srv/tasks/.task'); // still the Taskwarrior dir, untouched
    // where the sidecar used to live, for the one-time migration
    assert.equal(explicit.legacySidecarPath, '/srv/tasks/.task/gtd-sidecar.json');

    const xdg = resolveStore({ HOME: '/home/g', XDG_STATE_HOME: '/x/state' });
    assert.equal(xdg.appDataDir, '/x/state/task-manager');
    assert.equal(xdg.appDataSource, 'XDG_STATE_HOME');

    const home = resolveStore({ HOME: '/home/g' });
    assert.equal(home.appDataDir, '/home/g/.local/state/task-manager');
    assert.equal(home.appDataSource, 'HOME');
    assert.equal(home.sidecarPath, '/home/g/.local/state/task-manager/gtd-sidecar.json');
  });

  it('refuses to locate the app data dir when nothing points at it', () => {
    assert.throws(() => resolveStore({ TASKS_ROOT: '/srv/tasks' }), /TASKS_APP_DATA/);
  });

  it('lets an explicit TASKRC or SIDECAR_PATH win over the derived path', () => {
    const store = resolveStore({
      TASKS_ROOT: '/srv/tasks',
      HOME: '/home/g',
      TASKRC: '/etc/taskrc',
      SIDECAR_PATH: '/var/sidecar.json',
    });
    assert.equal(store.taskrc, '/etc/taskrc');
    assert.equal(store.sidecarPath, '/var/sidecar.json');
    // The roots still stand for everything else.
    assert.equal(store.dataDir, '/srv/tasks/.task');
  });

  // The regression guard: with nothing configured, resolution must not land
  // inside the checkout — that is exactly the layout coupling being removed.
  it('never resolves a path inside the repo checkout', () => {
    for (const env of [{ HOME: '/home/g' }, { XDG_DATA_HOME: '/x', HOME: '/home/g' }]) {
      const store = resolveStore(env);
      for (const p of [store.taskrc, store.sidecarPath]) {
        assert.equal(p.startsWith(WORKSPACE), false, `resolved into the checkout: ${p}`);
      }
    }
  });

  // With nothing at all to go on, refusing beats guessing: a cwd-relative root
  // is how the checkout coupling got in, and it would put the store wherever
  // the service manager happened to start us.
  it('refuses to guess a root when nothing is configured', () => {
    assert.throws(() => resolveStore({}), /TASKS_ROOT/);
  });

  it('refuses a root with no Taskwarrior store, naming the root and its source', async () => {
    const store = resolveStore({ TASKS_ROOT: join(dir, 'empty'), HOME: '/home/g' });
    assert.throws(
      () => assertStoreReady(store),
      (err) => {
        assert.match(err.message, new RegExp(join(dir, 'empty')));
        assert.match(err.message, /TASKS_ROOT/);
        return true;
      },
    );
  });

  // The live failure this was written for: TASKRC still pointed at the real
  // store while the root fell back to $HOME, so the taskrc check passed and the
  // app came up with the right tasks and a brand-new empty sidecar.
  it('refuses when an overridden taskrc exists but the root has no data dir', async () => {
    const real = join(dir, 'elsewhere');
    await mkdir(real, { recursive: true });
    await writeFile(join(real, '.taskrc'), 'data.location=/tmp/whatever\n');

    const store = resolveStore({ TASKS_ROOT: join(dir, 'drifted'), HOME: '/home/g', TASKRC: join(real, '.taskrc') });
    assert.throws(() => assertStoreReady(store), /disagree about where the store is/);
  });

  it('accepts a root whose taskrc exists, even with no sidecar yet', async () => {
    const root = join(dir, 'real');
    await mkdir(join(root, '.task'), { recursive: true });
    await writeFile(join(root, '.taskrc'), `data.location=${join(root, '.task')}\n`);

    const store = resolveStore({ TASKS_ROOT: root, HOME: '/home/g' });
    assert.doesNotThrow(() => assertStoreReady(store));
  });
});
