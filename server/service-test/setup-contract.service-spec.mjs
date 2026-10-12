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
import { mkdtemp, mkdir, rm, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TaskService } from '../../mcp/services/TaskService.mjs';
import { CONTRACT_BLOCK, CONTRACT_VERSION, MARKER_START, SOURCE } from '../../mcp/contract.mjs';
import { loadConfig } from './service-test.config.mjs';
import { FLOW_STAGE_ORDER } from './decorated-row-assertion.mjs';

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
  'uda.flowstage.values=queued,refined,dispatched,self-review,in-review,merged',
  // contract-version=5
  'flowstage.dispatched.waitingon=agent',
  'flowstage.in-review.waitingon=reviewers',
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
  // --- Contract upgrades -----------------------------------------------------
  // v4 renamed the first flow stage, inbox → queued, and v5 split reviewed into
  // self-review and in-review (reviewed → in-review): breaking changes (COMPAT in
  // the snippet), so declaring the new names is not enough — the block has to be
  // swapped in place, and every task still at an old stage moved to the new one.

  const V3_STAGE_LINE = 'uda.flowstage.values=inbox,refined,dispatched,reviewed,merged';
  const DEFAULT_STAGES = FLOW_STAGE_ORDER.join(',');
  const PREAMBLE = '# my own settings\nreport.mine.filter=+next';
  const EPILOGUE = '# after the block\nreport.later.filter=+waiting';

  // An app-installed store at contract v3: the current block, at v3's version
  // and with v3's stage values, between some config of the user's own.
  const seedV3AppStore = async () => {
    const dataDir = join(root, '.task');
    await mkdir(dataDir, { recursive: true });
    const v3Block = CONTRACT_BLOCK.replace(/^# contract-version=\d+$/m, '# contract-version=3')
      .replace(/^uda\.flowstage\.values=.*$/m, V3_STAGE_LINE)
      .trimEnd();
    await writeFile(taskrcPath(), `data.location=${dataDir}\n${PREAMBLE}\n\n${v3Block}\n\n${EPILOGUE}\n`, 'utf8');
  };

  // The raw CLI against the disposable store — the seed path for a stage value
  // no current tool can write. `rc.uda.flowstage.values` widens the store's
  // values for the one call, as a v3 store would have accepted it.
  const seedTask = async (description, ...attrs) => {
    const { stdout } = await execFileAsync(
      taskBin,
      [`rc:${taskrcPath()}`, 'rc.confirmation=off', 'rc.verbose=new-uuid',
        'rc.uda.flowstage.values=inbox,queued,refined,dispatched,reviewed,merged', 'add', ...attrs, '--', description],
      { encoding: 'utf8' },
    );
    return /([0-9a-f-]{36})/.exec(stdout)[1];
  };
  const seedStagedTasks = async () => {
    const pending = await seedTask('pending at inbox', 'flowstage:inbox', '+next');
    const done = await seedTask('done at inbox', 'flowstage:inbox');
    await execFileAsync(taskBin, [`rc:${taskrcPath()}`, 'rc.confirmation=off', done, 'done']);
    const other = await seedTask('at refined', 'flowstage:refined', '+next');
    const reviewed = await seedTask('at reviewed', 'flowstage:reviewed', '+waiting', 'waitingon:reviewers');
    return { pending, done, other, reviewed };
  };

  const tasksByUuid = async () =>
    new Map((await new TaskService({ taskBin, taskrc: taskrcPath() }).export()).map((t) => [t.uuid, t]));
  const effectiveStages = async () => {
    const { stdout } = await execFileAsync(taskBin, [`rc:${taskrcPath()}`, '_show'], { encoding: 'utf8' });
    return /^uda\.flowstage\.values=(.*)$/m.exec(stdout)?.[1];
  };
  const backups = async () => (await readdir(root)).filter((f) => f.startsWith('.taskrc.backup.'));

  // The stage list is tunable, so v3's values are no mismatch: what makes the
  // block one to swap is its version.
  it('reads a v3 store as an older block to replace, not as a mismatch', async () => {
    await seedV3AppStore();

    const status = await statusOf();

    assert.equal(status.installedVersion, 3);
    assert.deepEqual(status.missing, []);
    assert.deepEqual(status.mismatched, []);
    assert.equal(status.source, SOURCE.APP);
    assert.ok(status.installedVersion < status.expectedVersion, 'an older block of ours');
  });

  it('upgrades a v3 block in place, keeping the config around it, and backs the taskrc up', async () => {
    await seedV3AppStore();

    const { stdout } = await runSetup();

    const text = await readFile(taskrcPath(), 'utf8');
    assert.equal(await markerCount(), 1, 'replaced, not stacked');
    assert.ok(text.includes(`${PREAMBLE}\n\n${MARKER_START}`), 'config above the block kept');
    assert.ok(text.endsWith(`\n\n${EPILOGUE}\n`), 'config below the block kept');
    assert.ok(!text.includes(V3_STAGE_LINE));
    const status = await statusOf();
    assert.equal(status.satisfied, true, `missing ${status.missing} mismatched ${status.mismatched}`);
    assert.equal(status.installedVersion, CONTRACT_VERSION);
    assert.equal(await effectiveStages(), DEFAULT_STAGES);
    assert.equal((await backups()).length, 1);
    assert.match(stdout, new RegExp(`upgraded contract v3 → v${CONTRACT_VERSION}`, 'i'));
  });

  it('moves every task at the retired stage to queued, completed ones too, and only those', async () => {
    await seedV3AppStore();
    const { pending, done, other } = await seedStagedTasks();

    const { stdout } = await runSetup();

    const tasks = await tasksByUuid();
    assert.equal(tasks.get(pending).flowstage, 'queued');
    assert.deepEqual(tasks.get(pending).tags, ['next'], 'its bucket is untouched');
    assert.equal(tasks.get(done).flowstage, 'queued');
    assert.equal(tasks.get(done).status, 'completed', 'a completed task stays completed');
    assert.equal(tasks.get(other).flowstage, 'refined');
    assert.match(stdout, /2 task\(s\) flowstage inbox → queued/);
  });

  it('moves every task at reviewed to in-review, its bucket untouched', async () => {
    await seedV3AppStore();
    const { reviewed } = await seedStagedTasks();

    const { stdout } = await runSetup();

    const task = (await tasksByUuid()).get(reviewed);
    assert.equal(task.flowstage, 'in-review');
    assert.deepEqual(task.tags, ['waiting']);
    assert.equal(task.waitingon, 'reviewers');
    assert.match(stdout, /1 task\(s\) flowstage reviewed → in-review/);
  });

  // The stages are the user's: a list of their own without in-review has no
  // stage to move a reviewed task to, so it stays where it is.
  it('leaves reviewed tasks alone in a store whose own stages have no in-review', async () => {
    await runSetup();
    const own = 'uda.flowstage.values=inbox,queued,refined,dispatched,reviewed,merged';
    await writeFile(taskrcPath(), `${await readFile(taskrcPath(), 'utf8')}\n${own}\n`, 'utf8');
    const { reviewed } = await seedStagedTasks();

    const { stdout } = await runSetup();

    const task = (await tasksByUuid()).get(reviewed);
    assert.equal(task.flowstage, 'reviewed');
    assert.doesNotMatch(stdout, /→ in-review/);
  });

  it('is idempotent across the upgrade — a second run rewrites neither the taskrc nor a task', async () => {
    await seedV3AppStore();
    await seedStagedTasks();
    await runSetup();
    const text = await readFile(taskrcPath(), 'utf8');
    const modified = [...(await tasksByUuid()).values()].map((t) => t.modified);

    const { stdout } = await runSetup();

    assert.equal(await readFile(taskrcPath(), 'utf8'), text);
    assert.deepEqual([...(await tasksByUuid()).values()].map((t) => t.modified), modified);
    assert.equal((await backups()).length, 1, 'no second backup');
    assert.match(stdout, /already satisfied/i);
    assert.doesNotMatch(stdout, /→ queued/);
  });

  // The taskrc can be current while tasks are not — the plugin's own setup may
  // have upgraded the block first. The migration runs on its own.
  it('migrates tasks at the retired stage even when the taskrc is already current', async () => {
    await runSetup();
    const { pending } = await seedStagedTasks();
    const text = await readFile(taskrcPath(), 'utf8');

    await runSetup();

    assert.equal((await tasksByUuid()).get(pending).flowstage, 'queued');
    assert.equal(await readFile(taskrcPath(), 'utf8'), text, 'the taskrc is left alone');
  });

  // A store with no marker of ours written by an older plugin: the old stage
  // values and no stage blockers. There is no block to swap, so ours is
  // appended — Taskwarrior takes the last value, so the effective stages are the
  // new ones.
  it('appends the current block to an unmarked older-plugin store', async () => {
    // Arrange
    const olderPlugin = PLUGIN_UDAS.replace(/^uda\.flowstage\.values=.*$/m, V3_STAGE_LINE)
      .replace(/^flowstage\..*\n/gm, '');
    await seedForeignTaskrc(`${olderPlugin}\n${PLUGIN_URGENCY}`);
    const { pending } = await seedStagedTasks();

    // Act
    await runSetup();

    // Assert
    const markers = await markerCount();
    const status = await statusOf();
    const stages = await effectiveStages();
    const task = (await tasksByUuid()).get(pending);
    assert.equal(markers, 1);
    assert.equal(status.satisfied, true);
    assert.equal(stages, DEFAULT_STAGES);
    assert.equal(task.flowstage, 'queued');
  });

  // Never downgrade: a block written by a newer build is that build's to change.
  it('leaves a block newer than this build alone', async () => {
    await runSetup();
    const newer = (await readFile(taskrcPath(), 'utf8'))
      .replace(/^# contract-version=\d+$/m, `# contract-version=${CONTRACT_VERSION + 1}`)
      .replace(/^uda\.flowstage\.values=.*$/m, 'uda.flowstage.values=queued,refined,dispatched,reviewed,merged,shipped');
    await writeFile(taskrcPath(), newer, 'utf8');

    const { stdout } = await runSetup();

    assert.equal(await readFile(taskrcPath(), 'utf8'), newer);
    assert.match(stdout, /newer/i);
  });
});
