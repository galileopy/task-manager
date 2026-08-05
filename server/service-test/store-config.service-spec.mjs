// Where the app finds its data — resolved from configuration, never from where
// the repo happens to sit on disk.
//
// The defect this pins: both entrypoints used to derive the data root as
// `resolve(HERE, '../..')` ("my parent's parent is the tasks repo"), so moving
// or cloning the checkout silently repointed the taskrc and the sidecar. A
// missing sidecar reads as "fresh store" by design, which made a wrong root
// look like a working app with empty settings and no event history.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveStore, assertStoreReady } from '@task-manager/mcp/config';

const HERE = dirname(fileURLToPath(import.meta.url));
const WORKSPACE = resolve(HERE, '..', '..');

describe('store config resolution', () => {
  let dir;
  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'tasks-config-'));
  });
  after(() => rm(dir, { recursive: true, force: true }));

  it('derives every path from TASKS_ROOT', () => {
    const store = resolveStore({ TASKS_ROOT: '/srv/tasks' });
    assert.equal(store.tasksRoot, '/srv/tasks');
    assert.equal(store.taskrc, '/srv/tasks/.taskrc');
    assert.equal(store.dataDir, '/srv/tasks/.task');
    assert.equal(store.sidecarPath, '/srv/tasks/.task/gtd-sidecar.json');
    assert.equal(store.logsDir, '/srv/tasks/logs');
  });

  it('falls back to XDG_DATA_HOME, then to ~/.tasks', () => {
    const xdg = resolveStore({ XDG_DATA_HOME: '/x/data', HOME: '/home/g' });
    assert.equal(xdg.tasksRoot, '/x/data/tasks');
    assert.equal(xdg.rootSource, 'XDG_DATA_HOME');

    const home = resolveStore({ HOME: '/home/g' });
    assert.equal(home.tasksRoot, '/home/g/.tasks');
    assert.equal(home.rootSource, 'HOME');
  });

  it('lets an explicit TASKRC or SIDECAR_PATH win over the derived path', () => {
    const store = resolveStore({
      TASKS_ROOT: '/srv/tasks',
      TASKRC: '/etc/taskrc',
      SIDECAR_PATH: '/var/sidecar.json',
    });
    assert.equal(store.taskrc, '/etc/taskrc');
    assert.equal(store.sidecarPath, '/var/sidecar.json');
    // The root still stands for everything else.
    assert.equal(store.dataDir, '/srv/tasks/.task');
  });

  // The regression guard: with nothing configured, resolution must not land
  // inside the checkout — that is exactly the layout coupling being removed.
  it('never resolves a path inside the repo checkout', () => {
    for (const env of [{ HOME: '/home/g' }, { XDG_DATA_HOME: '/x' }]) {
      const store = resolveStore(env);
      assert.equal(
        store.taskrc.startsWith(WORKSPACE),
        false,
        `resolved into the checkout: ${store.taskrc}`,
      );
    }
  });

  // With nothing at all to go on, refusing beats guessing: a cwd-relative root
  // is how the checkout coupling got in, and it would put the store wherever
  // the service manager happened to start us.
  it('refuses to guess a root when nothing is configured', () => {
    assert.throws(() => resolveStore({}), /TASKS_ROOT/);
  });

  it('refuses a root with no Taskwarrior store, naming the root and its source', async () => {
    const store = resolveStore({ TASKS_ROOT: join(dir, 'empty') });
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

    const store = resolveStore({ TASKS_ROOT: join(dir, 'drifted'), TASKRC: join(real, '.taskrc') });
    assert.throws(() => assertStoreReady(store), /disagree about where the store is/);
  });

  it('accepts a root whose taskrc exists, even with no sidecar yet', async () => {
    const root = join(dir, 'real');
    await mkdir(join(root, '.task'), { recursive: true });
    await writeFile(join(root, '.taskrc'), `data.location=${join(root, '.task')}\n`);

    const store = resolveStore({ TASKS_ROOT: root });
    assert.doesNotThrow(() => assertStoreReady(store));
  });
});
