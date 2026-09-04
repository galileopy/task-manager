// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// `pnpm run teardown` — the mirror of setup: take back the two marker-delimited
// blocks setup wrote, and nothing else.
//
// The half worth pinning hardest is the refusal. The store is shared with the
// gtd plugin, whose own block declares the same contract keys — so a teardown
// that removed "the contract block" wherever it found one would silently break
// the plugin. Ownership, not satisfaction, decides.
//
// Driven as a child process with TASKS_ROOT and HOME set to throwaway dirs, so
// neither the real store nor the real ~/.taskrc is ever touched. The pure block
// surgery is tested directly against `removeMarkedBlocks`, which needs no store.

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, rm, readFile, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CONTRACT_BLOCK,
  CONTRACT_MARKERS,
  MARKER_START,
  removeMarkedBlocks,
} from '../../mcp/contract.mjs';
import { DEFAULT_ENTRYPOINT_MARKERS } from '../../mcp/config.mjs';
import { loadConfig } from './service-test.config.mjs';

const execFileAsync = promisify(execFile);

const HERE = dirname(fileURLToPath(import.meta.url));
// service-test -> server -> workspace -> mcp/*.mjs
const MCP_DIR = resolve(HERE, '..', '..', 'mcp');
const SETUP = join(MCP_DIR, 'setup.mjs');
const TEARDOWN = join(MCP_DIR, 'teardown.mjs');

describe('removeMarkedBlocks cuts a marker-delimited block out of config text', () => {
  const M = { start: '# START', end: '# END' };

  it('removes the block and the blank line the append put in front of it', () => {
    const before = 'data.location=/x\n';
    const { text, removed } = removeMarkedBlocks(`${before}\n# START\nkey=1\n# END\n`, M);

    assert.equal(removed, 1);
    assert.equal(text, before, 'the file is restored byte-for-byte');
  });

  it('keeps everything outside the block, before and after', () => {
    const { text } = removeMarkedBlocks('a=1\n# START\nk=2\n# END\nb=3\n', M);
    assert.equal(text, 'a=1\nb=3\n');
  });

  it('is a no-op when the block is absent', () => {
    const raw = 'a=1\nb=2\n';
    assert.deepEqual(removeMarkedBlocks(raw, M), { text: raw, removed: 0, unterminated: false });
  });

  it('removes every copy when a file somehow carries two', () => {
    const { text, removed } = removeMarkedBlocks('# START\nk=1\n# END\na=1\n# START\nk=2\n# END\n', M);
    assert.equal(removed, 2);
    assert.equal(text, 'a=1\n');
  });

  // A truncated or hand-edited file is not something to guess at: cutting to
  // end-of-file would take the user's own lines with it.
  it('refuses an unterminated block rather than cutting to end of file', () => {
    const raw = '# START\nk=1\nmine=keep\n';
    const { text, removed, unterminated } = removeMarkedBlocks(raw, M);

    assert.equal(unterminated, true);
    assert.equal(removed, 0);
    assert.equal(text, raw);
  });

  it('round-trips the real contract block appended the way setup appends it', () => {
    const base = 'data.location=/x\n';
    const installed = `${base}\n${CONTRACT_BLOCK.trimEnd()}\n`;
    assert.match(installed, new RegExp(MARKER_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

    assert.equal(removeMarkedBlocks(installed, CONTRACT_MARKERS).text, base);
  });
});

describe('pnpm run teardown removes what setup wrote', () => {
  const { taskBin } = loadConfig();
  let root;
  let home;

  before(async () => {
    root = await mkdtemp(join(tmpdir(), 'tasks-teardown-'));
    home = await mkdtemp(join(tmpdir(), 'tasks-teardown-home-'));
  });
  beforeEach(async () => {
    for (const d of [root, home]) {
      await rm(d, { recursive: true, force: true });
      await mkdir(d, { recursive: true });
    }
  });
  after(() => Promise.all([
    rm(root, { recursive: true, force: true }),
    rm(home, { recursive: true, force: true }),
  ]));

  const taskrcPath = () => join(root, '.taskrc');
  const homeTaskrc = () => join(home, '.taskrc');
  const appDataDir = () => join(root, 'appdata');

  // Explicit env, nothing inherited: TASKS_ROOT picks the store, HOME picks
  // where the machine-default rc lives, TASKS_APP_DATA keeps our seeded state in
  // the disposable root. A developer's exported TASKRC cannot reach the child.
  const run = (script, args = []) =>
    execFileAsync(process.execPath, [script, ...args], {
      encoding: 'utf8',
      env: {
        TASKS_ROOT: root,
        TASKS_APP_DATA: appDataDir(),
        TASK_BIN: taskBin,
        PATH: process.env.PATH,
        HOME: home,
      },
    });

  const backupsOf = async (dir, name) =>
    (await readdir(dir)).filter((f) => f.startsWith(`${name}.backup.`));

  const seedForeignTaskrc = async (body) => {
    const dataDir = join(root, '.task');
    await mkdir(dataDir, { recursive: true });
    await writeFile(taskrcPath(), `data.location=${dataDir}\n\n${body}\n`, 'utf8');
  };

  it('removes our contract block, restoring the taskrc setup started from', async () => {
    await run(SETUP);
    const configured = await readFile(taskrcPath(), 'utf8');
    assert.match(configured, new RegExp(MARKER_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

    const { stdout } = await run(TEARDOWN);

    const after = await readFile(taskrcPath(), 'utf8');
    assert.ok(!after.includes(MARKER_START), 'contract block gone');
    assert.match(after, /^data\.location=/m, 'the rest of the rc survives');
    assert.match(stdout, /Removed the contract block/i);
    assert.equal((await backupsOf(root, '.taskrc')).length, 1, 'backed up before writing');
  });

  it('is idempotent — a second run finds nothing to do', async () => {
    await run(SETUP);
    await run(TEARDOWN);
    const after = await readFile(taskrcPath(), 'utf8');

    const { stdout } = await run(TEARDOWN);

    assert.equal(await readFile(taskrcPath(), 'utf8'), after);
    assert.match(stdout, /Nothing to do/i);
    assert.equal((await backupsOf(root, '.taskrc')).length, 1, 'no second backup for a no-op');
  });

  it('--dry-run reports the removal and writes nothing', async () => {
    await run(SETUP);
    const configured = await readFile(taskrcPath(), 'utf8');

    const { stdout } = await run(TEARDOWN, ['--dry-run']);

    assert.equal(await readFile(taskrcPath(), 'utf8'), configured, 'file untouched');
    assert.equal((await backupsOf(root, '.taskrc')).length, 0, 'no backup written either');
    assert.match(stdout, /dry run/i);
    assert.match(stdout, /Would remove the contract block/i);
  });

  // The refusal. The plugin's block declares the same keys inside its own fence;
  // removing it would break the plugin, which is a separately installed artifact.
  it('refuses to remove a contract block the gtd plugin wrote', async () => {
    const pluginRc = [
      '# === GTD Configuration — added by gtd:init ===',
      CONTRACT_BLOCK.trimEnd(),
      'report.in.filter=status:pending limit:page (+in)',
      '# === end GTD Configuration ===',
    ].join('\n');
    await seedForeignTaskrc(pluginRc);
    const before = await readFile(taskrcPath(), 'utf8');

    const { stdout } = await run(TEARDOWN);

    assert.equal(await readFile(taskrcPath(), 'utf8'), before, 'must not touch the plugin block');
    assert.match(stdout, /task plugin/i);
  });

  // Contract keys set, but by a hand-rolled rc carrying no marker of ours.
  it('leaves an unrecognised (external) configuration alone', async () => {
    await seedForeignTaskrc('uda.gtdnote.type=string\nurgency.user.tag.someday.coefficient=-10.0');
    const before = await readFile(taskrcPath(), 'utf8');

    const { stdout } = await run(TEARDOWN);

    assert.equal(await readFile(taskrcPath(), 'utf8'), before);
    assert.match(stdout, /Leaving/i);
  });

  it('removes the machine-default entrypoint block, preserving the user lines around it', async () => {
    await writeFile(homeTaskrc(), '# my own setting\nregex=on\n', 'utf8');
    await run(SETUP, ['--default']);
    assert.match(await readFile(homeTaskrc(), 'utf8'), new RegExp(`include ${taskrcPath()}`));

    await run(TEARDOWN);

    const after = await readFile(homeTaskrc(), 'utf8');
    assert.ok(!after.includes(DEFAULT_ENTRYPOINT_MARKERS.start), 'entrypoint block gone');
    assert.ok(!after.includes(`include ${taskrcPath()}`), 'the include went with it');
    assert.match(after, /# my own setting\nregex=on/);
  });

  // Never data. Both dirs still stand, and the report says how to remove them.
  it('deletes no data, and prints the manual removal lines instead', async () => {
    await run(SETUP);

    const { stdout } = await run(TEARDOWN);

    assert.match(stdout, new RegExp(`rm -rf .?${appDataDir()}`));
    assert.match(stdout, new RegExp(`rm -rf .?${join(root, '.task')}`));
    assert.match(stdout, /pnpm service uninstall/);
    assert.match(stdout, /claude mcp remove tasks/);
    const stillThere = await readdir(root);
    assert.ok(stillThere.includes('.task'), 'Taskwarrior store untouched');
    assert.ok(stillThere.includes('appdata'), 'app data untouched');
  });

  it('says so when there is no taskrc at all', async () => {
    const { stdout } = await run(TEARDOWN);
    assert.match(stdout, /Nothing to do/i);
  });
});
