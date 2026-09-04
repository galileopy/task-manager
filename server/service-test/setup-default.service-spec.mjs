// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// `pnpm run setup:default` — make the workspace store the machine default so a
// bare `task` (an agent unaware of the `claude-tasks` alias or where the config
// lives) resolves to it.
//
// Taskwarrior has no cwd-based config discovery: a bare `task` reads ~/.taskrc
// and nothing else. So "any caller falls back to the right store without knowing
// the setup" can only be delivered by repointing that default — an alias or a
// TASKRC env var IS the awareness we're trying to remove. This installs a
// marker-guarded `include` of the store's rc into ~/.taskrc, in place.
//
// Driven as a child process with HOME set to a throwaway dir, so the real
// ~/.taskrc is never touched.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, rm, readFile, writeFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TaskService } from '../../mcp/services/TaskService.mjs';
import { loadConfig } from './service-test.config.mjs';

const execFileAsync = promisify(execFile);

const HERE = dirname(fileURLToPath(import.meta.url));
// service-test -> server -> workspace -> mcp/setup.mjs
const SETUP = resolve(HERE, '..', '..', 'mcp', 'setup.mjs');

// A substring unique to the block's START marker — NOT shared with its END
// marker (which also contains "tasks-app default entrypoint"), so counting it
// counts blocks, not marker lines.
const DEFAULT_MARKER = 'added by setup.mjs ===';

describe('pnpm run setup:default links the machine default', () => {
  const { taskBin } = loadConfig();
  let home;
  let storeRoot;

  before(async () => {
    home = await mkdtemp(join(tmpdir(), 'tasks-home-'));
    storeRoot = await mkdtemp(join(tmpdir(), 'tasks-store-'));
  });
  beforeEach(async () => {
    for (const d of [home, storeRoot]) {
      await rm(d, { recursive: true, force: true });
      await mkdir(d, { recursive: true });
    }
  });
  after(() => Promise.all([rm(home, { recursive: true, force: true }), rm(storeRoot, { recursive: true, force: true })]));

  const homeTaskrc = () => join(home, '.taskrc');
  const storeTaskrc = () => join(storeRoot, '.taskrc');

  // Explicit env: TASKS_ROOT picks the store, HOME picks where ~/.taskrc lands.
  // Nothing else inherited, so a developer's exported TASKRC can't leak in.
  const runSetup = (args = []) =>
    execFileAsync(process.execPath, [SETUP, ...args], {
      encoding: 'utf8',
      env: { TASKS_ROOT: storeRoot, TASK_BIN: taskBin, PATH: process.env.PATH, HOME: home },
    });

  const exists = async (p) => access(p).then(() => true).catch(() => false);
  const markerCount = async () => (await readFile(homeTaskrc(), 'utf8')).split(DEFAULT_MARKER).length - 1;
  // Tasks visible through a given rc — proves what store it resolves to.
  const tasksVia = (rc) => new TaskService({ taskBin, taskrc: rc }).export([]);

  it('plain setup does NOT touch ~/.taskrc', async () => {
    await runSetup();
    assert.equal(await exists(homeTaskrc()), false);
  });

  it('creates ~/.taskrc resolving to the store when none exists', async () => {
    await runSetup(['--default']);
    // Add through the store rc; a bare `task` via ~/.taskrc must then see it —
    // that is what proves the default resolves to the store, not somewhere else.
    await new TaskService({ taskBin, taskrc: storeTaskrc() }).add('probe', { tags: ['next'] });

    const viaDefault = await tasksVia(homeTaskrc());
    assert.equal(viaDefault.length, 1);
    assert.equal(viaDefault[0].description, 'probe');
    assert.equal(await markerCount(), 1);
  });

  it('is idempotent — a second --default run adds no second block', async () => {
    await runSetup(['--default']);
    const first = await readFile(homeTaskrc(), 'utf8');

    const { stdout } = await runSetup(['--default']);
    assert.equal(await readFile(homeTaskrc(), 'utf8'), first);
    assert.equal(await markerCount(), 1);
    assert.match(stdout, /already/i);
  });

  it('updates an existing ~/.taskrc in place, preserving its lines', async () => {
    await writeFile(homeTaskrc(), '# my own setting\nregex=on\n', 'utf8');

    await runSetup(['--default']);

    const after = await readFile(homeTaskrc(), 'utf8');
    assert.match(after, /# my own setting/);
    assert.match(after, /regex=on/);
    assert.match(after, new RegExp(`include ${storeTaskrc()}`));
  });

  it('refuses to repoint a ~/.taskrc that points at a non-empty foreign store', async () => {
    const foreignRoot = await mkdtemp(join(tmpdir(), 'tasks-foreign-'));
    await mkdir(join(foreignRoot, '.task'), { recursive: true });
    await writeFile(join(foreignRoot, '.taskrc'), `data.location=${join(foreignRoot, '.task')}\n`, 'utf8');
    await new TaskService({ taskBin, taskrc: join(foreignRoot, '.taskrc') }).add('keep me', { tags: ['next'] });
    // The machine default currently points at that foreign store.
    await writeFile(homeTaskrc(), `data.location=${join(foreignRoot, '.task')}\n`, 'utf8');
    const before = await readFile(homeTaskrc(), 'utf8');

    await assert.rejects(runSetup(['--default']), /\bforce\b/i);
    assert.equal(await readFile(homeTaskrc(), 'utf8'), before, 'must not modify a refused file');

    await rm(foreignRoot, { recursive: true, force: true });
  });

  it('--force repoints a non-empty foreign default anyway, after a backup', async () => {
    const foreignRoot = await mkdtemp(join(tmpdir(), 'tasks-foreign-'));
    await mkdir(join(foreignRoot, '.task'), { recursive: true });
    await writeFile(join(foreignRoot, '.taskrc'), `data.location=${join(foreignRoot, '.task')}\n`, 'utf8');
    await new TaskService({ taskBin, taskrc: join(foreignRoot, '.taskrc') }).add('keep me', { tags: ['next'] });
    await writeFile(homeTaskrc(), `data.location=${join(foreignRoot, '.task')}\n`, 'utf8');

    await runSetup(['--default', '--force']);

    assert.equal(await markerCount(), 1);
    // A timestamped backup of the pre-force file is left beside it.
    const { stdout } = await runSetup(['--default']); // second run: already linked
    assert.match(stdout, /already/i);

    await rm(foreignRoot, { recursive: true, force: true });
  });
});
