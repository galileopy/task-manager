#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The mirror of setup.mjs: take back the configuration setup wrote, and nothing
// else. Two blocks, both marker-delimited, both appended by us:
//
//   1. The .taskrc CONTRACT block in the store's rc (`pnpm run setup`).
//   2. The machine-default entrypoint block in ~/.taskrc (`setup:default`).
//
//   pnpm run teardown              # remove both, backing each file up first
//   pnpm run teardown --dry-run    # say what would change, write nothing
//
// TWO THINGS THIS DELIBERATELY WILL NOT DO.
//
// It never removes configuration that is not ours. The store is shared with the
// `gtd` Claude Code plugin, and the plugin's own block declares the same keys —
// so "the contract is satisfied" is not the question; "who wrote this block" is.
// `contractStatus()` answers it, and only SOURCE.APP is ours to cut.
//
// It never deletes data. Not the Taskwarrior store (that is Taskwarrior's, and
// it holds the user's tasks) and not our app data dir (it holds their settings
// and event log). Removing config is reversible; removing either of those is
// not. So teardown prints exactly what is left and the `rm -rf` lines that would
// remove it, and lets the user run them.

import { readFile, writeFile, copyFile, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { resolveStore, DEFAULT_ENTRYPOINT_MARKERS } from './config.mjs';
import { TaskService } from './services/TaskService.mjs';
import {
  CONTRACT_MARKERS,
  contractStatus as readContractStatus,
  removeMarkedBlocks,
  SOURCE,
} from './contract.mjs';

const {
  taskBin: TASK_BIN,
  taskrc: TASKRC,
  tasksRoot: TASKS_ROOT,
  dataDir: DATA_DIR,
  appDataDir: APP_DATA_DIR,
} = resolveStore(process.env);

const DRY_RUN = process.argv.includes('--dry-run');

// Why each source is or is not ours to remove. The store is shared, so this is
// the whole decision teardown makes.
const SOURCE_VERDICT = {
  [SOURCE.APP]: null, // ours — removed
  [SOURCE.PLUGIN]:
    'the contract block was written by the task plugin (`/task:setup`), inside its own fence. ' +
    'Removing it would break the plugin — run the plugin\'s own uninstall instead.',
  [SOURCE.EXTERNAL]:
    'the contract keys are set by config we do not recognise (a hand-rolled taskrc). Not ours to edit.',
  [SOURCE.NONE]: 'the store carries none of our configuration.',
};

const log = (m) => console.log(m);
const fail = (m) => { console.error(`\n✗ ${m}`); process.exit(1); };

async function main() {
  if (DRY_RUN) log('— dry run: nothing will be written —\n');
  const changed = [await removeContractBlock(), await removeDefaultEntrypoint()];
  reportOutcome(changed.some(Boolean));
  await reportRemainingData();
}

// 1. The contract block in the store's taskrc — but only if it is ours.
async function removeContractBlock() {
  if (!(await exists(TASKRC))) {
    log(`✓ No taskrc at ${TASKRC} — nothing to remove.`);
    return false;
  }
  const status = await contractStatus();
  const refusal = SOURCE_VERDICT[status.source];
  if (refusal) {
    log(`… Leaving ${TASKRC} alone: ${refusal}`);
    return false;
  }
  return cutBlock(TASKRC, CONTRACT_MARKERS, `contract block (v${status.installedVersion ?? '?'})`);
}

// Ask the store who configured it. Reading the EFFECTIVE config needs the `task`
// binary; when it is already gone (an uninstall in progress is exactly when that
// happens) fall back to the pure read of the taskrc text, which still separates
// our block from the plugin's — that distinction is a marker and a fence, both
// comments, so it never needed `_show` in the first place.
async function contractStatus() {
  const taskrc = await readFile(TASKRC, 'utf8');
  try {
    return await new TaskService({ taskBin: TASK_BIN, taskrc: TASKRC }).contractStatus();
  } catch {
    log('… Taskwarrior is not runnable; reading the taskrc text alone for ownership.');
    return readContractStatus({ taskrc });
  }
}

// 2. The machine-default entrypoint block in ~/.taskrc. Independent of the
//    store's rc — and when the store IS ~/.taskrc, setup never wrote one.
async function removeDefaultEntrypoint() {
  const home = join(homedir(), '.taskrc');
  if (resolve(home) === resolve(TASKRC)) return false;
  if (!(await exists(home))) return false;
  return cutBlock(home, DEFAULT_ENTRYPOINT_MARKERS, 'default entrypoint block');
}

// The one write path: back up, cut every copy of the block, report. A file that
// does not carry the block is left untouched and unbacked-up, which is what makes
// a second run a no-op rather than a pile of identical backups.
async function cutBlock(path, markers, label) {
  const raw = await readFile(path, 'utf8');
  const { text, removed, unterminated } = removeMarkedBlocks(raw, markers);
  if (unterminated) {
    fail(`${path} has an unterminated ${label} (\`${markers.start}\` with no closing marker).\n  Remove it by hand.`);
  }
  if (removed === 0) {
    log(`✓ No ${label} in ${path} — nothing to remove.`);
    return false;
  }
  if (DRY_RUN) {
    log(`Would remove the ${label} (${removed}×) from ${path}, after a timestamped backup.`);
    return true;
  }
  const backup = await backupFile(path);
  await writeFile(path, text, 'utf8');
  log(`✓ Removed the ${label} from ${path} (backup ${backup})`);
  return true;
}

// The same backup idiom setup.mjs uses before it appends: a timestamped copy
// beside the file, never overwritten.
async function backupFile(path) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '');
  const backup = `${path}.backup.${stamp}`;
  await copyFile(path, backup);
  return backup;
}

function reportOutcome(changed) {
  if (changed) log(`\n${DRY_RUN ? 'Teardown would remove the blocks above.' : 'Teardown complete — the configuration setup wrote is gone.'}`);
  else log('\nNothing to do — none of our configuration is installed.');
}

// 3. What is left, and the exact lines that remove it. Printed, never run: one
//    of these paths is the user's tasks and the other is their settings and
//    event history.
async function reportRemainingData() {
  log('\nData is left in place — remove it by hand if you mean to:');
  log(`\n  # our app data (sidecar DB, logs) — ours, safe to delete once the app is gone`);
  log(`  rm -rf ${quote(APP_DATA_DIR)}`);
  log(`\n  # the Taskwarrior store — Taskwarrior's, NOT ours. It holds your tasks;`);
  log(`  # delete it only if you are done with Taskwarrior itself.`);
  log(`  rm -rf ${quote(DATA_DIR)}`);
  log(`  #   (and its config: ${TASKRC})`);
  log(`\nAlso: \`pnpm service uninstall\` for the launchd/systemd unit, and`);
  log('`claude mcp remove tasks` for the stdio MCP registration.');
  log(`\nStore root ${TASKS_ROOT}.`);
}

const quote = (p) => (/[^\w@%+=:,./-]/.test(p) ? `'${p.replaceAll("'", `'\\''`)}'` : p);

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

main().catch((err) => fail(err.message));
