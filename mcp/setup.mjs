#!/usr/bin/env node
// Portable, idempotent setup for tasks-mcp / tasks-server: check Taskwarrior is
// installed, resolve the same store the service will read (config.mjs), ensure a
// TASKRC exists, then make sure that store carries the .taskrc CONTRACT —
// the UDAs `TaskService.modify()` / the `/api/v1` PATCH set, plus the urgency
// coefficients `TaskService.list()` and the dashboard rank by.
//
//   pnpm setup                    # uses the configured store (TASKS_ROOT → …)
//   TASKS_ROOT=$HOME/.tasks pnpm setup
//
// The same store is shared with the `gtd` Claude Code plugin, and either artifact
// may be installed first. So setup asks the service what the store already has
// (`contractStatus()`) rather than assuming: a store the plugin already
// configured is reported and left alone — appending our block on top of it would
// leave two blocks declaring the same keys.
//
// Re-runnable: with the contract already satisfied it writes nothing.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile, copyFile, mkdir, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { resolveStore } from './config.mjs';
import { TaskService } from './services/TaskService.mjs';
import {
  CONTRACT_BLOCK,
  CONTRACT_VERSION,
  MARKER_START,
  SOURCE,
  versionMatches,
} from './contract.mjs';

const execFileAsync = promisify(execFile);

// The same resolution the running service uses (config.mjs), so setup configures
// exactly the rc that will be read — including creating it under the configured
// root when it does not exist yet.
const { taskBin: TASK_BIN, taskrc: TASKRC } = resolveStore(process.env);

// How each source reads in the report. The store is shared, so "who configured
// this" is a real question with more than one right answer.
const SOURCE_LABEL = {
  [SOURCE.APP]: 'this app (contract block in the taskrc)',
  [SOURCE.PLUGIN]: 'the gtd plugin (its own block, via /gtd:init)',
  [SOURCE.EXTERNAL]: 'something else — the keys are set, by config we do not recognise',
  [SOURCE.NONE]: 'nothing yet',
};

const log = (m) => console.log(m);
const fail = (m) => { console.error(`\n✗ ${m}`); process.exit(1); };

async function main() {
  await requireTaskwarrior();
  const created = await ensureTaskrc();

  const tasks = new TaskService({ taskBin: TASK_BIN, taskrc: TASKRC });
  const before = await tasks.contractStatus();

  if (before.satisfied) return reportSatisfied(before);

  const backup = await installContract(before, created);
  await verifyContract(tasks, backup);
  reportInstalled();
}

// 1. Taskwarrior present?
async function requireTaskwarrior() {
  try {
    const { stdout } = await execFileAsync(TASK_BIN, ['--version'], { encoding: 'utf8' });
    log(`✓ Taskwarrior ${stdout.trim()} (${TASK_BIN})`);
  } catch {
    fail(`Taskwarrior not found at "${TASK_BIN}".\n  Install it:  brew install task  |  apt install taskwarrior  |  dnf install task\n  Or set TASK_BIN to its path and re-run.`);
  }
}

// 2. Ensure a TASKRC exists. If not, create a minimal one with a sibling data
//    dir — the same shape gtd:init writes for a fresh install. Returns whether we
//    created it (a fresh file has no backup to make later).
async function ensureTaskrc() {
  if (await exists(TASKRC)) {
    log(`✓ Using TASKRC ${TASKRC}`);
    return false;
  }
  const dataDir = join(dirname(TASKRC), '.task');
  await mkdir(dataDir, { recursive: true });
  await writeFile(TASKRC, `data.location=${dataDir}\n`, 'utf8');
  log(`✓ Created ${TASKRC} (data.location=${dataDir})`);
  return true;
}

// 3a. Nothing to do — but say which source got here first, and whether its
//     version can be checked at all. The plugin's block carries no version, so
//     "unknown" is the honest answer rather than a mismatch.
function reportSatisfied(status) {
  log(`✓ Contract v${CONTRACT_VERSION} already satisfied — configured by ${SOURCE_LABEL[status.source]}`);
  reportVersion(status);
  log('\nThe MCP modify/PATCH path and urgency ranking will work on this store.');
  logPluginHint();
}

function reportVersion(status) {
  const matches = versionMatches(status);
  if (matches === null) {
    log('  Version: unversioned block, so a future contract bump will not be detectable here.');
  } else if (!matches) {
    log(`  ⚠ Version mismatch: store has v${status.installedVersion}, this build expects v${CONTRACT_VERSION}.`);
    log(`    Remove the block between the ${MARKER_START} markers and re-run to update it.`);
  }
}

// The other half of the store's config, which is not ours to install.
function logPluginHint() {
  log('For the GTD reports, contexts and aliases, install the gtd plugin and run `/gtd:init`.');
}

// 3b. Append the block. Reported, not silent: appending to a store something else
//     already half-configured means the file now declares some keys twice (our
//     values, identical, and last-wins in Taskwarrior) — the user should know why.
async function installContract(status, created) {
  reportPartialStore(status);
  const backup = created ? null : await backupTaskrc();
  const raw = await readFile(TASKRC, 'utf8');
  await writeFile(TASKRC, `${raw.replace(/\s*$/, '\n')}\n${CONTRACT_BLOCK.trimEnd()}\n`, 'utf8');
  log(`✓ Appended contract v${CONTRACT_VERSION} block to TASKRC`);
  return backup;
}

// Say so when we are completing someone else's half-configured store: the file
// then declares some keys twice — our values, identical, and Taskwarrior takes
// the last — and a user reading the taskrc later deserves to know why.
function reportPartialStore(status) {
  if (status.source === SOURCE.NONE) return;
  log(`… Store partly configured by ${SOURCE_LABEL[status.source]}, missing: ${status.missing.join(', ')}`);
  log('  Appending our contract block to complete it (identical values; Taskwarrior takes the last).');
}

async function backupTaskrc() {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '');
  const backup = `${TASKRC}.backup.${stamp}`;
  await copyFile(TASKRC, backup);
  log(`✓ Backed up TASKRC → ${backup}`);
  return backup;
}

// 4. Verify Taskwarrior now reports every contract key as set.
async function verifyContract(tasks, backup) {
  const after = await tasks.contractStatus();
  if (!after.satisfied) {
    fail(`Contract keys did not register: ${after.missing.join(', ')}.\n  Inspect ${TASKRC}${backup ? ` (backup at ${backup})` : ''}.`);
  }
  log(`✓ Verified ${after.keys.length} contract keys (UDAs + urgency coefficients)`);
}

function reportInstalled() {
  log('\nSetup complete. The MCP modify/PATCH path will not error on a vanilla');
  log('Taskwarrior, and a ranked list puts +next above +someday.');
  logPluginHint();
}

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

main().catch((err) => fail(err.message));
