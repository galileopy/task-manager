// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// A disposable Taskwarrior store for one spec file: a temp data dir plus a test
// .taskrc pointing at it, so tests exercise the REAL `task` binary against
// throwaway state and never touch the user's `.task/`. Taskwarrior is the
// real owned dependency here (the Postgres analogue) — run for real, not mocked.

import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { CONTRACT_BLOCK } from '../../mcp/contract.mjs';

const execFileAsync = promisify(execFile);

const REMOVE_TREE = { recursive: true, force: true };
const SETTLE_POLL_MS = 50;
const SETTLE_LIMIT_MS = 10_000;

// A store configured by an older contract version: the current block without
// the keys `dropPrefix` names, under that version's marker. Written into `root`
// (the caller owns its lifecycle); answers the .taskrc path.
export async function writeStaleContractStore({ root, version, dropPrefix }) {
  const dataDir = join(root, 'task');
  const taskrc = join(root, 'taskrc');
  const block = CONTRACT_BLOCK.split('\n')
    .filter((line) => !line.startsWith(dropPrefix))
    .join('\n')
    .replace(/^# contract-version=\d+$/m, `# contract-version=${version}`);
  await mkdir(dataDir, { recursive: true });
  await writeFile(taskrc, `data.location=${dataDir}\n\n${block}\n`);
  return taskrc;
}

// Create the temp store and write its .taskrc. The contract block is the very
// block `pnpm run setup` installs (imported, not re-spelled), so the UDAs
// modify()/PATCH set and the urgency coefficients a ranked list depends on
// resolve exactly as in production. `taskrcExtra` lines go after the block, where
// a user's own overrides sit, so a spec can configure the store as a user would.
export async function createTestStore({ taskBin = 'task', taskrcExtra = [] } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'tasks-service-test-'));
  const dataDir = join(dir, 'task');
  const taskrc = join(dir, 'taskrc');
  const sidecarPath = join(dir, 'gtd-sidecar.json');

  await mkdir(dataDir, { recursive: true });
  // rc.confirmation/rc.json.array are set per-invocation by TaskService; here we
  // only need the data location + the contract block.
  const extra = taskrcExtra.length ? `\n${taskrcExtra.join('\n')}\n` : '';
  await writeFile(taskrc, `data.location=${dataDir}\n\n${CONTRACT_BLOCK}\n${extra}`);
  await initializeStore(taskBin, taskrc);

  return {
    taskrc,
    sidecarPath,
    // Raw CLI against the disposable store — the seed path for state the service
    // has no API to create (recurring templates). Store fixture, not a mock: it
    // drives the same real `task` binary TaskService does.
    async seed(args) {
      const { stdout } = await execFileAsync(
        taskBin,
        [`rc:${taskrc}`, 'rc.confirmation=off', ...args],
        { encoding: 'utf8' },
      );
      return stdout;
    },
    // Truncate: wipe the store between tests so each test arranges its own world
    // and depends on nothing another left behind. Taskwarrior 3.x keeps all
    // state in a single `taskchampion.sqlite3` (no flat *.data files), so the
    // clean truncate is to remove the whole data dir and recreate it empty.
    async reset() {
      await waitForStoreIdle(taskrc);
      await rm(dataDir, REMOVE_TREE);
      await mkdir(dataDir, { recursive: true });
      await initializeStore(taskBin, taskrc);
      await rm(sidecarPath, { force: true });
    },
    async destroy() {
      await waitForStoreIdle(taskrc);
      await rm(dir, REMOVE_TREE);
    },
  };
}

// A store's first open creates its database, and Taskwarrior does not guard
// that against itself: two `task` processes opening an empty data dir at once
// can fail ("database is locked" setting up WAL, "no such table: tasks"). A
// test's first request fans out parallel reads, so the harness opens the store
// once, alone, before any test touches it.
async function initializeStore(taskBin, taskrc) {
  await execFileAsync(taskBin, [`rc:${taskrc}`, 'rc.confirmation=off', 'export'], { encoding: 'utf8' });
}

// A request that fails part-way answers while its sibling `task` reads still
// run (Promise.all rejects on the first error). Deleting the data dir under
// them let a straggler write into the next test's fresh store, or into a
// directory mid-removal (ENOTEMPTY). Wait until no `task` process is on this
// store's taskrc, which is unique to it.
async function waitForStoreIdle(taskrc) {
  const deadline = Date.now() + SETTLE_LIMIT_MS;
  while (await isStoreBusy(taskrc)) {
    if (Date.now() > deadline) throw new Error(`task processes on ${taskrc} still running after ${SETTLE_LIMIT_MS}ms`);
    await new Promise((res) => setTimeout(res, SETTLE_POLL_MS));
  }
}

async function isStoreBusy(taskrc) {
  try {
    await execFileAsync('pgrep', ['-f', `rc:${taskrc}`]);
    return true;
  } catch {
    return false; // pgrep exits 1 when nothing matches
  }
}
