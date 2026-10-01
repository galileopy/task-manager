// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// `pnpm run setup` — installing the contract into a store, in both install orders.
//
// The two artifacts that share this store (this app and the gtd Claude Code
// plugin) are companions: either may be installed first and neither requires
// the other. So setup has to be able to tell an already-configured store from an
// unconfigured one, say WHICH source configured it, and never stack a second
// contract block on top of one that is already there.
//
// Driven as a child process, because that is the surface a user runs.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TaskService } from '../../mcp/services/TaskService.mjs';
import { MARKER_START, SOURCE } from '../../mcp/contract.mjs';
import { loadConfig } from './service-test.config.mjs';

const execFileAsync = promisify(execFile);

const HERE = dirname(fileURLToPath(import.meta.url));
// service-test -> server -> workspace -> mcp/setup.mjs
const SETUP = resolve(HERE, '..', '..', 'mcp', 'setup.mjs');

// Stands in for the contract portion of the gtd plugin's taskrc-snippet (as of
// gtd 0.12.0), which declares the same UDAs and coefficients inside its own
// block. Inlined rather than read from the installed plugin so the spec is
// hermetic — it must not depend on whether this machine has the plugin.
const PLUGIN_UDAS = [
  'uda.context.type=string',
  'uda.context.label=Context',
  'uda.waitingon.type=string',
  'uda.waitingon.label=WaitingOn',
  'uda.gtdnote.type=string',
  'uda.gtdnote.label=Notes',
  'uda.gtdparent.type=string',
  'uda.gtdparent.label=ParentTask',
  'uda.estimate.type=numeric',
  'uda.estimate.label=Estimate',
  'uda.estimate.default=30',
  'uda.energy.type=string',
  'uda.energy.label=Energy',
  'uda.energy.values=high,medium,low',
  'uda.energy.default=medium',
  'uda.brainpower.type=string',
  'uda.brainpower.label=BrainPower',
  'uda.brainpower.values=H,M,L',
  'uda.brainpower.default=M',
  // contract-version=2
  'uda.flowstage.type=string',
  'uda.flowstage.label=FlowStage',
  'uda.flowstage.values=inbox,refined,dispatched,reviewed,merged',
  // contract-version=3
  'uda.rank.type=numeric',
  'uda.rank.label=Rank',
].join('\n');

const PLUGIN_URGENCY = [
  'urgency.user.tag.in.coefficient=-10.0',
  'urgency.user.tag.next.coefficient=15.0',
  'urgency.user.tag.waiting.coefficient=-5.0',
  'urgency.user.tag.someday.coefficient=-10.0',
  'urgency.uda.priority.H.coefficient=6.0',
  'urgency.uda.priority.M.coefficient=3.0',
  'urgency.uda.priority.L.coefficient=1.0',
].join('\n');

describe('pnpm run setup installs the contract', () => {
  const { taskBin } = loadConfig();
  let root;

  before(async () => {
    root = await mkdtemp(join(tmpdir(), 'tasks-setup-'));
  });
  beforeEach(async () => {
    await rm(root, { recursive: true, force: true });
    await mkdir(root, { recursive: true });
  });
  after(() => rm(root, { recursive: true, force: true }));

  const taskrcPath = () => join(root, '.taskrc');
  const appDataDir = () => join(root, 'appdata');
  const seededSidecar = () => join(appDataDir(), 'gtd-sidecar.json');

  // The child's environment is built explicitly, not inherited: TASKS_ROOT is the
  // resolver's first choice (config.mjs), so setup configures the disposable root
  // — and passing nothing else means an exported TASKRC in the developer's shell
  // cannot reach the child and repoint it at the real store. TASKS_APP_DATA points
  // our app data dir at the disposable root too, so setup never seeds a sidecar
  // into the real ~/.local/state. HOME is passed because the `task` binary itself
  // refuses to run without one; TASKS_ROOT/TASKS_APP_DATA take precedence over it
  // in the resolver, so it cannot move either home.
  const runSetup = () =>
    execFileAsync(process.execPath, [SETUP], {
      encoding: 'utf8',
      env: {
        TASKS_ROOT: root,
        TASKS_APP_DATA: appDataDir(),
        TASK_BIN: taskBin,
        PATH: process.env.PATH,
        HOME: process.env.HOME,
      },
    });

  const statusOf = () => new TaskService({ taskBin, taskrc: taskrcPath() }).contractStatus();

  const markerCount = async () =>
    (await readFile(taskrcPath(), 'utf8')).split(MARKER_START).length - 1;

  // Seed a store configured by something other than us: no marker of ours.
  const seedForeignTaskrc = async (body) => {
    const dataDir = join(root, '.task');
    await mkdir(dataDir, { recursive: true });
    await writeFile(taskrcPath(), `data.location=${dataDir}\n\n${body}\n`, 'utf8');
  };

  it('configures a fresh root and reports itself as the source', async () => {
    const { stdout } = await runSetup();

    const status = await statusOf();
    assert.equal(status.satisfied, true, `missing: ${status.missing}`);
    assert.equal(status.source, SOURCE.APP);
    assert.equal(await markerCount(), 1);
    assert.match(stdout, /contract/i);
  });

  // A brand-new store is not blank to `task _show` — Taskwarrior ships a few of
  // our contract keys as defaults. It must still read as `none`, not `external`,
  // and a first-ever setup must not warn about a foreign store it is completing.
  it('reads a brand-new store as source none, and setup does not warn of a foreign store', async () => {
    const dataDir = join(root, '.task');
    await mkdir(dataDir, { recursive: true });
    await writeFile(taskrcPath(), `data.location=${dataDir}\n`, 'utf8');

    const before = await statusOf();
    assert.equal(before.source, SOURCE.NONE, 'a fresh store is none, not external');

    const { stdout } = await runSetup();
    assert.doesNotMatch(stdout, /partly configured/i, 'no foreign-store warning on a fresh install');
  });

  it('is idempotent — a second run changes nothing', async () => {
    await runSetup();
    const first = await readFile(taskrcPath(), 'utf8');

    const { stdout } = await runSetup();

    assert.equal(await readFile(taskrcPath(), 'utf8'), first);
    assert.equal(await markerCount(), 1);
    assert.match(stdout, /already/i);
  });

  // plugin-then-app: the plugin got here first and its block already satisfies
  // the contract. Appending ours would leave two blocks declaring the same keys.
  it('leaves a plugin-configured store alone and names the plugin as the source', async () => {
    await seedForeignTaskrc(`${PLUGIN_UDAS}\n${PLUGIN_URGENCY}\nreport.in.filter=status:pending limit:page (+in)`);

    const { stdout } = await runSetup();

    assert.equal(await markerCount(), 0, 'must not append a second contract block');
    const status = await statusOf();
    assert.equal(status.satisfied, true);
    assert.equal(status.source, SOURCE.PLUGIN);
    assert.match(stdout, /task plugin/i);
  });

  // An OLDER plugin (or a hand-rolled rc) that declares the UDAs but none of the
  // urgency coefficients: the store is half-configured, which is exactly the
  // state that produced arbitrary `limit` results. Setup must complete it.
  it('completes a store that has the UDAs but not the urgency coefficients', async () => {
    await seedForeignTaskrc(PLUGIN_UDAS);

    const before = await statusOf();
    assert.equal(before.satisfied, false);
    assert.ok(before.missing.some((k) => k.startsWith('urgency.user.tag.')));

    await runSetup();

    assert.equal(await markerCount(), 1);
    assert.equal((await statusOf()).satisfied, true);
  });

  // The app-data half: our own state is provisioned separately from the
  // Taskwarrior store, and lands in our dir — never inside .task.
  it('creates the app data dir and seeds an empty sidecar, outside the Taskwarrior store', async () => {
    await runSetup();

    assert.equal(existsSync(appDataDir()), true, 'app data dir created');
    assert.equal(existsSync(seededSidecar()), true, 'sidecar seeded');
    assert.deepEqual(JSON.parse(await readFile(seededSidecar(), 'utf8')), {});
    // and NOT dropped inside the Taskwarrior data dir
    assert.equal(existsSync(join(root, '.task', 'gtd-sidecar.json')), false);
  });

  // A pre-split install still has its sidecar in the Taskwarrior data dir. Setup
  // must NOT seed an empty one over it — that file migrates on first run, and a
  // fresh empty seed would pre-empt (and so lose) it.
  it('leaves a legacy sidecar to migrate rather than seeding an empty one', async () => {
    const legacy = join(root, '.task', 'gtd-sidecar.json');
    await mkdir(dirname(legacy), { recursive: true });
    await writeFile(legacy, JSON.stringify({ contexts: [{ id: 'x' }] }), 'utf8');

    await runSetup();

    assert.equal(existsSync(seededSidecar()), false, 'left for the runtime migration');
  });
});
