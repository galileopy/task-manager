#!/usr/bin/env node
// Portable, idempotent setup for tasks-mcp / tasks-server, modelled on
// `gtd:init`: check Taskwarrior is installed, resolve the same TASK_BIN/TASKRC
// the service uses, ensure a TASKRC exists, then append the UDA block this
// service requires (marker-guarded, with a backup) so `TaskService.modify()`
// works on a machine that doesn't have the full GTD config.
//
//   npm run setup                 # uses TASKRC/TASK_BIN env or the same
//                                 # defaults as TaskService
//   TASKRC=$HOME/.taskrc npm run setup
//
// Re-runnable: if the block (or the UDAs from gtd:init) are already present it
// reports and exits without touching the file.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile, copyFile, mkdir, access } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..'); // workspace/mcp -> workspace -> tasks

// Same resolution as services/TaskService.mjs, so setup configures exactly the
// rc the running service will read.
const TASK_BIN = process.env.TASK_BIN || 'task';
const TASKRC = process.env.TASKRC || join(REPO_ROOT, '.taskrc');
const SNIPPET = join(HERE, 'taskrc.uda-snippet');

const MARKER_START = '# === tasks-mcp UDAs — added by setup.mjs ===';
const MARKER_END = '# === end tasks-mcp UDAs ===';
// Probe UDA: if Taskwarrior already reports this one as configured (e.g. a
// future gtd:init snippet declares it), there's nothing to do.
const PROBE = 'uda.gtdparent.type';
// The UDAs the snippet declares; verified after append and named in the summary.
const REQUIRED_UDAS = ['context', 'waitingon', 'gtdnote', 'gtdparent', 'estimate', 'energy', 'brainpower'];

const log = (m) => console.log(m);
const fail = (m) => { console.error(`\n✗ ${m}`); process.exit(1); };

async function main() {
  await requireTaskwarrior();
  const created = await ensureTaskrc();
  if (await alreadyConfigured()) return summary();
  const backup = await appendUdaBlock(created);
  await verifyUdas(backup);
  summary();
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
//    dir — same shape gtd:init writes for a fresh install. Returns whether we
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

// 3. Already configured — either gtd:init declared the probe UDA, or our own
//    marker block is already in the file.
async function alreadyConfigured() {
  const before = await taskShow();
  if (new RegExp(`^${PROBE.replace(/\./g, '\\.')}=`, 'm').test(before)) {
    log('✓ Required UDAs already configured (gtdparent present) — nothing to do.');
    return true;
  }
  const raw = await readFile(TASKRC, 'utf8');
  if (raw.includes(MARKER_START)) {
    log('✓ tasks-mcp UDA block already present — nothing to do.');
    return true;
  }
  return false;
}

// 4. Back up (skipped when we just created the file — nothing to lose), then
//    append the marker-wrapped snippet. Returns the backup path, or null.
async function appendUdaBlock(created) {
  const backup = created ? null : await backupTaskrc();
  const raw = await readFile(TASKRC, 'utf8');
  const snippet = await readFile(SNIPPET, 'utf8');
  const block = `\n${MARKER_START}\n${snippet.trimEnd()}\n${MARKER_END}\n`;
  await writeFile(TASKRC, raw.replace(/\s*$/, '\n') + block, 'utf8');
  log('✓ Appended tasks-mcp UDA block to TASKRC');
  return backup;
}

async function backupTaskrc() {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '');
  const backup = `${TASKRC}.backup.${stamp}`;
  await copyFile(TASKRC, backup);
  log(`✓ Backed up TASKRC → ${backup}`);
  return backup;
}

// 5. Verify Taskwarrior now accepts the UDAs.
async function verifyUdas(backup) {
  const after = await taskShow();
  for (const uda of REQUIRED_UDAS) {
    if (!new RegExp(`^uda\\.${uda}\\.type=`, 'm').test(after)) {
      fail(`UDA "${uda}" did not register. Inspect ${TASKRC}${backup ? ` (backup at ${backup})` : ''}.`);
    }
  }
  log(`✓ Verified: ${REQUIRED_UDAS.join(', ')}`);
}

function summary() {
  log('\nSetup complete. The MCP modify/PATCH path will not error on a vanilla');
  log('Taskwarrior. For the full GTD reports/urgency config, run `/gtd:init`.');
}

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

async function taskShow() {
  // `_show` dumps the effective configuration; we grep it for the probe UDA.
  const { stdout } = await execFileAsync(TASK_BIN, [`rc:${TASKRC}`, 'rc.confirmation=off', '_show'], { encoding: 'utf8' });
  return stdout;
}

main().catch((err) => fail(err.message));
