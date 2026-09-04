#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// `pnpm doctor` — one health report for an install, instead of inferring it from
// four separate commands (setup, service status, curl, task --version).
//
// It lives at the workspace ROOT, in no package, because it is the only thing
// here that legitimately spans both: the store/contract half belongs to
// @task-manager/mcp, the unit/liveness half to @task-manager/server, and server
// depends on mcp — never the reverse. Putting it in mcp/ would invert that
// dependency; putting it in server/ would make the store owner's diagnosis a
// server feature. A dev-facing root script importing both by relative path
// inverts nothing.
//
// Every check REUSES the code the real entrypoints use — resolveStore,
// assertStoreReady, TASKWARRIOR_INSTALL_HINT, TaskService.contractStatus(),
// buildServiceSpec + the platform adapter's status() — so doctor cannot disagree
// with the thing it is diagnosing.
//
// Exit 0 when everything REQUIRED passes. A service that is not installed and a
// server that is not running are legitimate states (foreground dev), not
// failures: only a missing/unusable `task`, an unsatisfied contract, an
// unresolvable or absent store, or too old a Node exit 1.

import { existsSync } from 'node:fs';
import {
  resolveStore,
  assertStoreReady,
  TASKWARRIOR_INSTALL_HINT,
} from './mcp/config.mjs';
import { TaskService } from './mcp/services/TaskService.mjs';
import { CONTRACT_VERSION, SOURCE, versionMatches } from './mcp/contract.mjs';
import { buildServiceSpec } from './server/service/spec.mjs';
import * as launchd from './server/service/adapters/launchd.mjs';
import * as systemd from './server/service/adapters/systemd.mjs';
import * as windows from './server/service/adapters/windows.mjs';

const MIN_NODE_MAJOR = 22;
// The service port first, then the foreground default — the two modes the README
// documents, in the order a running install is most likely to be found on.
const PROBE_PORTS = [1024, 4173];
const PROBE_TIMEOUT_MS = 800;
const ADAPTERS = { darwin: launchd, linux: systemd, win32: windows };

// Same labels setup.mjs prints for "who configured this store" — the store is
// shared with the task plugin, so the answer has more than one right value.
const SOURCE_LABEL = {
  [SOURCE.APP]: 'this app (contract block in the taskrc)',
  [SOURCE.PLUGIN]: 'the task plugin (/task:setup)',
  [SOURCE.EXTERNAL]: 'something else (keys set by config we do not recognise)',
  [SOURCE.NONE]: 'nothing yet',
};

const MARK = { pass: '✓', fail: '✗', info: '·', warn: '⚠' };
let failed = false;

function report(level, label, detail, ...notes) {
  if (level === 'fail') failed = true;
  console.log(`${MARK[level]} ${label.padEnd(18)} ${detail}`);
  for (const note of notes.flatMap((n) => String(n).split('\n'))) {
    if (note.trim()) console.log(`  ${' '.repeat(18)} ${note}`);
  }
}

async function main() {
  console.log('tasks-workspace doctor\n');
  checkNode();
  const store = checkStore();
  const tasks = store && (await checkTaskwarrior(store));
  if (tasks) await checkContract(tasks);
  await checkAppData(store);
  await checkService();
  await checkHttp();
  console.log(failed ? '\n✗ Problems found — see the ✗ lines above.' : '\n✓ Install looks sound.');
  process.exitCode = failed ? 1 : 0;
}

// 1. Node. Checked first and independently of everything else: node:sqlite (the
//    sidecar's whole storage layer) only exists from 22.
function checkNode() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major >= MIN_NODE_MAJOR) return report('pass', 'node', process.version);
  report('fail', 'node', `${process.version} — need ≥ ${MIN_NODE_MAJOR}.`, 'node:sqlite (the sidecar store) requires it.');
}

// 2+3. Store resolution and readiness, through the same two functions every
//      entrypoint uses. Resolution is reported even when readiness fails —
//      "which root did it pick, and from which env var" is the whole point of
//      the check, and a TASKS_ROOT mismatch is invisible otherwise.
function checkStore() {
  let store;
  try {
    store = resolveStore(process.env);
  } catch (err) {
    report('fail', 'store', 'unresolvable', err.message);
    return null;
  }
  report('info', 'store root', `${store.tasksRoot}  (from ${store.rootSource})`, `taskrc ${store.taskrc}`, `data dir ${store.dataDir}`);
  try {
    assertStoreReady(store);
    report('pass', 'store', 'taskrc and data dir both present');
  } catch (err) {
    report('fail', 'store', 'not ready', err.message);
  }
  return store;
}

// 4. Taskwarrior itself. The binary is resolved from the store (TASK_BIN), and a
//    missing one prints the hint config.mjs already owns rather than a second
//    spelling of the same install advice.
async function checkTaskwarrior(store) {
  reportSkillCommand(store);
  const tasks = new TaskService({ taskBin: store.taskBin, taskrc: store.taskrc });
  let version;
  try {
    version = await tasks.version();
  } catch (err) {
    report('fail', 'taskwarrior', `not usable (${store.taskBin})`, err.message, TASKWARRIOR_INSTALL_HINT);
    return null;
  }
  // 2.6 (Ubuntu 22.04/24.04 apt) and 3.x both pass the suite — CI runs against both.
  report('pass', 'taskwarrior', `${version}  (${store.taskBin})`);
  return tasks;
}

// The `task` plugin's skills always run plain `task`, so they can only follow
// Taskwarrior's own defaults; the app follows TASK_BIN. A TASK_BIN that is not
// `task` means the dashboard and the skills run different binaries, and a
// divergence in what they show belongs here, not in a skill session.
function reportSkillCommand(store) {
  const skillsDiverge = store.taskBin !== 'task';
  report(
    skillsDiverge ? 'warn' : 'info',
    'task command',
    `app: ${store.taskBin}${skillsDiverge ? '  (TASK_BIN)' : ''}  ·  /task:* skills: task`,
    ...(skillsDiverge ? ['The skills ignore TASK_BIN: they run plain `task` against Taskwarrior\'s default store.'] : []),
  );
}

// 5. The .taskrc contract — the UDAs the write path needs and the urgency
//    coefficients the dashboard ranks by. Unsatisfied is a hard failure: writes
//    error on a vanilla store.
async function checkContract(tasks) {
  let status;
  try {
    status = await tasks.contractStatus();
  } catch (err) {
    return report('fail', 'contract', 'could not be read', err.message);
  }
  const who = `configured by ${SOURCE_LABEL[status.source]}`;
  if (!status.satisfied) {
    return report('fail', 'contract', `v${CONTRACT_VERSION} NOT satisfied — ${who}`, `missing: ${status.missing.join(', ')}`, 'Run `pnpm run setup`.');
  }
  const versionNote = versionNoteFor(status);
  report('pass', 'contract', `v${CONTRACT_VERSION} satisfied (${status.keys.length} keys) — ${who}`, ...versionNote);
}

// The plugin's block carries no version, so "unversioned" is the honest answer
// rather than a mismatch — same reading setup.mjs takes.
function versionNoteFor(status) {
  const matches = versionMatches(status);
  if (matches === null) return ['Unversioned block — a future contract bump will not be detectable here.'];
  if (!matches) return [`⚠ store has v${status.installedVersion}, this build expects v${CONTRACT_VERSION}.`];
  return [];
}

// 6. Our own data home. A missing sidecar DB is "first run", not a fault — the
//    Sidecar creates it (and migrates a JSON one) on first open.
async function checkAppData(store) {
  if (!store) return;
  const dbPath = (await loadSidecarModule()).deriveDbPath(store.sidecarPath);
  const dirOk = existsSync(store.appDataDir);
  report(dirOk ? 'pass' : 'info', 'app data', `${store.appDataDir}  (from ${store.appDataSource})${dirOk ? '' : ' — missing; `pnpm run setup` creates it'}`);
  report(existsSync(dbPath) ? 'pass' : 'info', 'sidecar', existsSync(dbPath) ? dbPath : `${dbPath} — not created yet (first run creates it)`);
}

// The sidecar module pulls in node:sqlite, which prints an ExperimentalWarning at
// import time. Reusing its path derivation is worth more than re-spelling the
// .json→.db rule here, so import it lazily with that one warning muted — a
// doctor report must not open with a warning about its own diagnostics.
async function loadSidecarModule() {
  const emitWarning = process.emitWarning;
  process.emitWarning = () => {};
  try {
    return await import('./server/gtd/sidecar.mjs');
  } finally {
    process.emitWarning = emitWarning;
  }
}

// 7. The background unit. Shallow by design: the adapters' status() resolves to
//    the platform's own text either way (it maps the error to a string), so
//    doctor only answers loaded / not loaded and points at `pnpm service status`
//    for the detail.
async function checkService() {
  const adapter = ADAPTERS[process.platform];
  if (!adapter) return report('info', 'service', `no adapter for platform "${process.platform}"`);
  let spec;
  try {
    spec = buildServiceSpec(process.env);
  } catch (err) {
    return report('info', 'service', 'spec could not be built', err.message);
  }
  const unit = existsSync(adapter.unitPath(spec));
  const loaded = looksLoaded(await adapter.status(spec));
  if (loaded) return report('pass', 'service', `${spec.label} loaded`, '`pnpm service status` for the detail.');
  report('info', 'service', `${spec.label} ${unit ? 'unit present but not loaded' : 'not installed'}`, 'Not an error — `pnpm dev` is a valid way to run. `pnpm service install` to run it in the background.');
}

// The adapters hand back whatever the platform printed (or the error message),
// so "loaded" is read off that text rather than an exit code we no longer have.
function looksLoaded(text) {
  const t = String(text);
  return !/could not find|not find service|no such|not loaded|Could not find/i.test(t) && /label|Loaded:|=|state/i.test(t);
}

// 8. Liveness. Probes the contract endpoint because it proves more than a 200 on
//    `/`: the answer says which store the RUNNING process resolved, which is how
//    a doctor run in a shell with a different TASKS_ROOT than the unit shows up.
async function checkHttp() {
  for (const port of PROBE_PORTS) {
    const answer = await probe(port);
    if (!answer) continue;
    return report('pass', 'server', `responding on http://localhost:${port}`, `GET /api/v1/contract → ${answer}`);
  }
  report('info', 'server', `not running on ${PROBE_PORTS.join(' or ')}`, 'Not an error — start it with `pnpm dev`, or `pnpm service install` for the background service.');
}

async function probe(port) {
  try {
    const res = await fetch(`http://localhost:${port}/api/v1/contract`, {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    const body = await res.json().catch(() => null);
    if (!body) return `HTTP ${res.status}`;
    return `HTTP ${res.status} · satisfied=${body.satisfied ?? body.contract?.satisfied ?? '?'}`;
  } catch {
    return null;
  }
}

// MCP registration is deliberately NOT checked: it would mean shelling out to a
// `claude` CLI that need not be installed for this app to be healthy, and its
// absence would read as a fault it isn't.

main().catch((err) => {
  console.error(`\n✗ doctor itself failed: ${err.message}`);
  process.exit(1);
});
