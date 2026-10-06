#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Portable, idempotent setup for tasks-mcp / tasks-server. Two homes to provision,
// because Taskwarrior is a dependency we WRAP, not a place we store our things:
//
//   1. The Taskwarrior STORE (the dependency's data): check `task` is installed,
//      resolve the same store the service will read (config.mjs), ensure a TASKRC
//      exists, and make that store carry the .taskrc CONTRACT — the UDAs
//      `TaskService.modify()` / the `/api/v1` PATCH set, plus the urgency
//      coefficients `TaskService.list()` and the dashboard rank by.
//      An older contract block is upgraded in place, and tasks still carrying a
//      UDA value the contract renamed are migrated to the new name.
//   2. Our own APP DATA: create the app data dir and seed an empty sidecar, so
//      our state lives in our dir and never inside Taskwarrior's `.task`.
//
//   pnpm run setup                        # the default store (~/.taskrc + ~/.task) + ~/.local/state/task-manager
//   TASKS_ROOT=/path/to/store pnpm run setup   # a non-default store
//
// The same store is shared with the `gtd` Claude Code plugin, and either artifact
// may be installed first. So setup asks the service what the store already has
// (`contractStatus()`) rather than assuming: a store the plugin already
// configured is reported and left alone — appending our block on top of it would
// leave two blocks declaring the same keys.
//
// Re-runnable: with the contract already satisfied and nothing left to migrate
// it writes nothing.

import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile, copyFile, mkdir, access } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import {
  resolveStore,
  DEFAULT_ENTRYPOINT_MARKERS,
  TASKWARRIOR_INSTALL_HINT,
  installedManagers,
  pickTaskwarriorInstaller,
} from './config.mjs';
import { createInterface } from 'node:readline/promises';
import { TaskService } from './services/TaskService.mjs';
import {
  CONTRACT_BLOCK,
  CONTRACT_MARKERS,
  CONTRACT_VERSION,
  MARKER_START,
  SOURCE,
  describeGaps,
  isBlockToReplace,
  isNewerBlock,
  replaceMarkedBlock,
  versionMatches,
} from './contract.mjs';

const execFileAsync = promisify(execFile);

// The same resolution the running service uses (config.mjs), so setup configures
// exactly the rc that will be read — including creating it under the configured
// root when it does not exist yet — and provisions the same app data dir.
const {
  taskBin: TASK_BIN,
  taskrc: TASKRC,
  appDataDir: APP_DATA_DIR,
  sidecarPath: SIDECAR_PATH,
  legacySidecarPath: LEGACY_SIDECAR_PATH,
} = resolveStore(process.env);

// --default: also make this store the MACHINE default (~/.taskrc), so a bare
// `task` — a caller unaware of the alias or where the config lives — resolves to
// it. Off unless asked: it is a global change, run knowingly once. --force lets
// it repoint a default that currently points at a non-empty foreign store.
const LINK_DEFAULT = process.argv.includes('--default') || process.argv.includes('--link-default');
const FORCE = process.argv.includes('--force');
// --install-taskwarrior: consent, up front, to run the platform package manager
// when the binary is missing. Without it a TTY is asked; a non-TTY run is told
// the exact command and stops.
const INSTALL_TASKWARRIOR = process.argv.includes('--install-taskwarrior');

const { start: DEFAULT_MARKER_START, end: DEFAULT_MARKER_END } = DEFAULT_ENTRYPOINT_MARKERS;

// How each source reads in the report. The store is shared, so "who configured
// this" is a real question with more than one right answer.
const SOURCE_LABEL = {
  [SOURCE.APP]: 'this app (contract block in the taskrc)',
  [SOURCE.PLUGIN]: 'the task plugin (its own block, via /task:setup)',
  [SOURCE.EXTERNAL]: 'something else — the keys are set, by config we do not recognise',
  [SOURCE.NONE]: 'nothing yet',
};

const log = (m) => console.log(m);
const fail = (m) => { console.error(`\n✗ ${m}`); process.exit(1); };

async function main() {
  await requireTaskwarrior();
  const created = await ensureTaskrc();

  const tasks = new TaskService({ taskBin: TASK_BIN, taskrc: TASKRC });
  await ensureContract(tasks, created);
  await migrateValueRenames(tasks);

  await ensureAppData();

  if (LINK_DEFAULT) await ensureDefaultEntrypoint();
}

// 3. Bring the taskrc to this build's contract. Four outcomes, by what the
//    store already carries: a block from a newer build is left alone (never
//    downgrade); an older block of ours is swapped in place; a store missing or
//    mis-setting keys with no block of ours gets the block appended; a
//    satisfied store is reported and left alone.
async function ensureContract(tasks, created) {
  const before = await tasks.contractStatus();
  if (isNewerBlock(before)) return reportNewerBlock(before);
  if (isBlockToReplace(before)) {
    const backup = await upgradeContract(before);
    await verifyContract(tasks, backup);
    return reportInstalled();
  }
  if (before.satisfied) return reportSatisfied(before);
  const backup = await installContract(before, created);
  await verifyContract(tasks, backup);
  reportInstalled();
}

// 5. Move stored tasks off any UDA value the contract renamed. Runs on every
//    setup, not only after an upgrade: the taskrc may already be current (the
//    plugin's setup, or a hand edit, got there first) while tasks are not.
async function migrateValueRenames(tasks) {
  for (const { uda, from, to, migrated } of await tasks.migrateValueRenames()) {
    if (migrated > 0) log(`✓ Migrated ${migrated} task(s) ${uda} ${from} → ${to}`);
  }
}

// Our own data — provisioned separately from the Taskwarrior store. Create the
// app data dir and seed an empty sidecar so a fresh install owns a valid one
// from the start. When a legacy sidecar (the pre-split ~/.task location) is still
// present, leave it: the running Sidecar migrates it on first load, and seeding
// here would create an empty file that pre-empts that migration.
async function ensureAppData() {
  await mkdir(APP_DATA_DIR, { recursive: true });
  if (await exists(SIDECAR_PATH)) {
    log(`✓ App data at ${APP_DATA_DIR} (sidecar present)`);
    return;
  }
  if (await exists(LEGACY_SIDECAR_PATH)) {
    log(`… App data at ${APP_DATA_DIR}; the legacy sidecar (${LEGACY_SIDECAR_PATH}) migrates on first run.`);
    return;
  }
  await writeFile(SIDECAR_PATH, '{}\n', 'utf8');
  log(`✓ Seeded an empty sidecar at ${SIDECAR_PATH}`);
}

// 1. Taskwarrior present? The probe and the install guidance are shared with the
//    server's boot guard, so setup and startup can't advise differently.
async function requireTaskwarrior() {
  const missing = await probeTaskwarrior();
  if (!missing) return;
  const installer = pickTaskwarriorInstaller(installedManagers(process.env));
  if (!installer) fail(missingTaskwarriorMessage(missing));
  if (!(await consentToInstall(installer))) {
    fail(`${missingTaskwarriorMessage(missing)}\n  Or let setup run it:  ${installer.join(' ')}\n  (pass --install-taskwarrior, or answer y at the prompt)`);
  }
  await runInstaller(installer);
  const stillMissing = await probeTaskwarrior();
  if (stillMissing) {
    fail(`Taskwarrior is still not usable at ${TASK_BIN} after \`${installer.join(' ')}\` ran.\n  ${TASKWARRIOR_INSTALL_HINT.replace('\n', '\n  ')}`);
  }
}

// The probe shared with the server's boot guard. Logs the version and returns
// null when the binary answers; returns the error when it does not.
async function probeTaskwarrior() {
  try {
    log(`✓ Taskwarrior ${await new TaskService({ taskBin: TASK_BIN }).version()} (${TASK_BIN})`);
    return null;
  } catch (err) {
    return err;
  }
}

function missingTaskwarriorMessage(err) {
  return `${err.message}\n  ${TASKWARRIOR_INSTALL_HINT.replace('\n', '\n  ')}`;
}

// Consent is the flag, or a "y" on an interactive terminal. A pipe or a CI run
// never gets a prompt it cannot answer.
async function consentToInstall(installer) {
  if (INSTALL_TASKWARRIOR) return true;
  if (!process.stdin.isTTY || !process.stdout.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(`Taskwarrior is not installed. Run \`${installer.join(' ')}\` now? [y/N] `);
    return /^y(es)?$/i.test(answer.trim());
  } finally {
    rl.close();
  }
}

async function runInstaller([bin, ...args]) {
  log(`… Running ${[bin, ...args].join(' ')}`);
  await new Promise((resolveRun, reject) => {
    const child = spawn(bin, args, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolveRun() : reject(new Error(`${bin} exited with ${code}`))));
  });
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
    log(`    Re-run setup to swap the block between the ${MARKER_START} markers for this one.`);
  }
}

// The other half of the store's config, which is not ours to install.
function logPluginHint() {
  log('For the GTD reports, contexts and aliases, install the task plugin and run `/task:setup`.');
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
  log(`… Store partly configured by ${SOURCE_LABEL[status.source]}, ${describeGaps(status).join('; ')}`);
  log('  Appending our contract block to complete it (Taskwarrior takes the last value of a key).');
}

// 3c. Swap an older contract block for this one, in place: the user's config
//     around it stays where it is, and the taskrc is backed up first.
async function upgradeContract(status) {
  const raw = await readFile(TASKRC, 'utf8');
  const { text, replaced } = replaceMarkedBlock(raw, CONTRACT_MARKERS, CONTRACT_BLOCK.replace(/\s*$/, '\n'));
  if (!replaced) fail(`The contract block in ${TASKRC} has no end marker; fix it by hand and re-run.`);
  const backup = await backupTaskrc();
  await writeFile(TASKRC, text, 'utf8');
  log(`✓ Upgraded contract v${status.installedVersion} → v${CONTRACT_VERSION} in place`);
  return backup;
}

// 3d. A block from a newer build is that build's to change; rewriting it would
//     roll its keys back. Say so, and write nothing.
function reportNewerBlock(status) {
  log(`⚠ The store carries contract v${status.installedVersion}, newer than this build's v${CONTRACT_VERSION} — left as is.`);
  log('  Update the app to match the store, rather than rolling the store back.');
}

const backupTaskrc = () => backupFile(TASKRC);

async function backupFile(path) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '');
  const backup = `${path}.backup.${stamp}`;
  await copyFile(path, backup);
  log(`✓ Backed up ${path} → ${backup}`);
  return backup;
}

// 4. Verify Taskwarrior now reports every contract key as set, to its value.
async function verifyContract(tasks, backup) {
  const after = await tasks.contractStatus();
  if (!after.satisfied) {
    fail(`Contract keys did not register (${describeGaps(after).join('; ')}).\n  Inspect ${TASKRC}${backup ? ` (backup at ${backup})` : ''}.`);
  }
  log(`✓ Verified ${after.keys.length} contract keys (UDAs + urgency coefficients)`);
}

function reportInstalled() {
  log('\nSetup complete. The MCP modify/PATCH path will not error on a vanilla');
  log('Taskwarrior, and a ranked list puts +next above +someday.');
  logPluginHint();
}

// --- Machine default entrypoint (--default) ---------------------------------
// Taskwarrior has no cwd-based config discovery: a bare `task` reads ~/.taskrc
// and nothing else. So the only way an unaware caller falls back to this store
// is if it IS the machine default. We inject a marker-guarded `include` of the
// store's rc rather than a copy, so the store rc stays the single source of
// truth, and append it so its `data.location` wins over anything above.
async function ensureDefaultEntrypoint() {
  const home = join(homedir(), '.taskrc');
  if (resolve(home) === resolve(TASKRC)) {
    return log('… The store rc IS the machine default (~/.taskrc) — nothing to link.');
  }
  if (!(await exists(home))) {
    await writeFile(home, defaultBlock(), 'utf8');
    return verifyDefault(home, 'Created');
  }
  const raw = await readFile(home, 'utf8');
  if (raw.includes(DEFAULT_MARKER_START)) {
    return log('✓ Default entrypoint already installed in ~/.taskrc — nothing to do.');
  }
  await guardForeignDefault(home);
  const backup = await backupFile(home);
  await writeFile(home, `${raw.replace(/\s*$/, '\n')}\n${defaultBlock()}`, 'utf8');
  log(`✓ Linked ~/.taskrc → ${TASKRC} (backup ${backup})`);
  await verifyDefault(home, 'Linked');
}

function defaultBlock() {
  return `${DEFAULT_MARKER_START}\ninclude ${TASKRC}\n${DEFAULT_MARKER_END}\n`;
}

// Refuse to repoint a default that already points at a DIFFERENT store holding
// real tasks — that is someone's live Taskwarrior, not ours to hijack. Same
// store (already pointing here) or an empty one is fine to take over.
async function guardForeignDefault(home) {
  const current = await dataLocation(home);
  if (current && resolve(current) === resolve(await dataLocation(TASKRC))) return;
  const count = await taskCount(home);
  if (count > 0 && !FORCE) {
    fail(
      `~/.taskrc already points at a store with ${count} task(s) (${current}) that is not the app store.\n` +
        `  Refusing to repoint it. Re-run with --force to override — a timestamped backup is always made first.`,
    );
  }
}

async function verifyDefault(home, verb) {
  const resolved = await dataLocation(home);
  const expected = await dataLocation(TASKRC);
  if (!resolved || resolve(resolved) !== resolve(expected)) {
    fail(`${home} does not resolve to the store data dir (${expected}); got ${resolved}.`);
  }
  log(`✓ ${verb} ~/.taskrc — a bare \`task\` now uses ${resolved}`);
}

// Read one config value / the task count THROUGH a given rc, so we see exactly
// what a bare `task` reading that rc would.
async function dataLocation(rc) {
  const { stdout } = await execFileAsync(TASK_BIN, [`rc:${rc}`, 'rc.confirmation=off', '_show'], { encoding: 'utf8' });
  return /^data\.location=(.*)$/m.exec(stdout)?.[1]?.trim() || null;
}

async function taskCount(rc) {
  try {
    const { stdout } = await execFileAsync(
      TASK_BIN,
      [`rc:${rc}`, 'rc.verbose=nothing', 'rc.confirmation=off', 'count'],
      { encoding: 'utf8' },
    );
    return Number(stdout.trim()) || 0;
  } catch {
    return 0;
  }
}

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

main().catch((err) => fail(err.message));
