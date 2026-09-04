// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Where the data lives — the single answer for every entrypoint (the HTTP
// server, the stdio MCP, setup, and the service installer).
//
// This used to be derived from the checkout's position on disk
// (`resolve(HERE, '../../..')` — "my parent's parent's parent is the tasks
// repo"), which made the app portable only by accident: moving or cloning it
// silently repointed the Taskwarrior store and the sidecar. Configuration
// decides now, and a root with no store is an error rather than an empty start.
//
// Nothing here reads process.env implicitly — callers pass the environment, so
// resolution is a pure function of its input and can be tested without
// mutating the process. The runtime entrypoints pass `process.env`.

import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';

// Two data homes, resolved independently. Taskwarrior is a dependency we WRAP:
// we point at its store, but our own state lives in our own directory, never
// inside its data dir.
//
//   1. The TASKWARRIOR STORE — the taskrc + `.task` data dir. Root precedence,
//      first match wins: TASKS_ROOT is the deliberate answer; XDG_DATA_HOME is
//      the Linux convention; $HOME is the last resort — the root is HOME itself,
//      so the taskrc and data dir land on Taskwarrior's own defaults (~/.taskrc,
//      ~/.task) and a bare `task` reads the same store, with no indirection.
//   2. Our APP DATA — the sidecar and logs. Its own precedence: TASKS_APP_DATA
//      is the deliberate answer; XDG_STATE_HOME is the convention for state that
//      is machine-local and regenerable-ish; ~/.local/state is that convention's
//      default. This is OUR data; it does not belong under ~/.task.
const ROOT_ENV = 'TASKS_ROOT';
const XDG_DATA_ENV = 'XDG_DATA_HOME';
const HOME_ENV = 'HOME';
const APP_DATA_ENV = 'TASKS_APP_DATA';
const XDG_STATE_ENV = 'XDG_STATE_HOME';

// Layout under each home. Kept here so the installer, setup and the server can't
// disagree about where the store, the sidecar or the logs go.
const TASKRC_NAME = '.taskrc';
const DATA_DIR_NAME = '.task';
const APP_DIR_NAME = 'task-manager'; // our dir under XDG_STATE_HOME / ~/.local/state
const SIDECAR_NAME = 'gtd-sidecar.json';
const LOGS_DIR_NAME = 'logs';

/**
 * Resolve both data homes and every path under them.
 *
 * @param {Record<string,string|undefined>} env - the environment to read.
 * @returns {{
 *   tasksRoot: string, rootSource: string, taskrc: string, dataDir: string,
 *   appDataDir: string, appDataSource: string,
 *   sidecarPath: string, legacySidecarPath: string, logsDir: string, taskBin: string,
 * }}
 *
 * `TASKRC` and `SIDECAR_PATH` override their derived paths — an existing
 * install can keep its store or sidecar exactly where it is while everything
 * else moves. The sidecar and logs hang off the APP DATA dir, not the
 * Taskwarrior data dir: they are ours, not Taskwarrior's. `legacySidecarPath` is
 * where the sidecar used to live (inside the Taskwarrior data dir) — the loader
 * migrates from it once.
 */
export function resolveStore(env = {}) {
  const { tasksRoot, rootSource } = resolveRoot(env);
  const { appDataDir, appDataSource } = resolveAppData(env);
  const dataDir = join(tasksRoot, DATA_DIR_NAME);
  return {
    tasksRoot,
    rootSource,
    taskrc: env.TASKRC || join(tasksRoot, TASKRC_NAME),
    dataDir,
    appDataDir,
    appDataSource,
    sidecarPath: env.SIDECAR_PATH || join(appDataDir, SIDECAR_NAME),
    legacySidecarPath: join(dataDir, SIDECAR_NAME),
    logsDir: join(appDataDir, LOGS_DIR_NAME),
    taskBin: env.TASK_BIN || 'task',
  };
}

// The Taskwarrior store root. See the precedence note at the top of the file.
function resolveRoot(env) {
  if (env[ROOT_ENV]) return { tasksRoot: env[ROOT_ENV], rootSource: ROOT_ENV };
  if (env[XDG_DATA_ENV]) return { tasksRoot: join(env[XDG_DATA_ENV], 'tasks'), rootSource: XDG_DATA_ENV };
  if (env[HOME_ENV]) return { tasksRoot: env[HOME_ENV], rootSource: HOME_ENV };
  // No configuration and no HOME (a bare service-manager environment). Falling
  // back to the working directory is what coupled this to the checkout in the
  // first place, so refuse instead and let the caller be explicit.
  throw new Error(
    `Cannot locate the tasks data root: set ${ROOT_ENV} (no ${XDG_DATA_ENV} or ${HOME_ENV} in the environment).`,
  );
}

// Our own app data dir, resolved independently of the Taskwarrior store. The
// generated service unit pins TASKS_APP_DATA (spec.mjs), because the sparse
// launchd/systemd env carries no HOME or XDG to fall back on.
function resolveAppData(env) {
  if (env[APP_DATA_ENV]) return { appDataDir: env[APP_DATA_ENV], appDataSource: APP_DATA_ENV };
  if (env[XDG_STATE_ENV]) return { appDataDir: join(env[XDG_STATE_ENV], APP_DIR_NAME), appDataSource: XDG_STATE_ENV };
  if (env[HOME_ENV]) return { appDataDir: join(env[HOME_ENV], '.local', 'state', APP_DIR_NAME), appDataSource: HOME_ENV };
  throw new Error(
    `Cannot locate the app data dir: set ${APP_DATA_ENV} (no ${XDG_STATE_ENV} or ${HOME_ENV} in the environment).`,
  );
}

/**
 * Assert the resolved store is actually there, and throw a message that says
 * how to fix it.
 *
 * Two conditions, because either one alone can be satisfied by an unrelated
 * path: the taskrc must exist (there is a Taskwarrior store to read), AND the
 * root's data dir must exist (this root is where that store lives). The second
 * is what catches a stale `TASKRC` pointing at a real store while the root has
 * drifted somewhere else — the case where the app comes up with your tasks but
 * a brand-new empty sidecar, i.e. no settings and no event history.
 *
 * A missing sidecar *file* is not an error: it means "first run" under a root
 * that setup has already prepared, and the Sidecar starts empty by design.
 */
export function assertStoreReady(store) {
  const fix =
    `Run \`pnpm run setup\` to create a store there, or set ${ROOT_ENV} to the root that holds it.`;
  if (!existsSync(store.taskrc)) {
    throw new Error(
      `No Taskwarrior store at ${store.tasksRoot} (root from ${store.rootSource}): ` +
        `${store.taskrc} does not exist.\n${fix}`,
    );
  }
  if (!existsSync(store.dataDir)) {
    throw new Error(
      `Root ${store.tasksRoot} (from ${store.rootSource}) has no data dir at ${store.dataDir}, ` +
        `but ${store.taskrc} exists — the root and the taskrc disagree about where the store is.\n${fix}`,
    );
  }
  return store;
}

/**
 * How to get the one dependency we require. Spelled once: `pnpm run setup` and the
 * server's boot guard both print it, so they cannot drift into giving different
 * advice about the same missing binary.
 *
 * We depend on Taskwarrior rather than shipping it — this app is a layer around
 * it, not a distributor of it — which makes "not installed" an ordinary setup
 * state to explain, not an internal error to report.
 */
export const TASKWARRIOR_INSTALL_HINT =
  'Install it:  brew install task  |  apt install taskwarrior  |  dnf install task\n' +
  'Or set TASK_BIN to its path.';

// How each package manager installs Taskwarrior, in the order we prefer them:
// brew is the one that also works on Linux and needs no sudo. The package is
// `taskwarrior` on Debian/Ubuntu and `task` everywhere else.
const TASKWARRIOR_INSTALLERS = [
  ['brew', ['brew', 'install', 'task']],
  ['apt-get', ['sudo', 'apt-get', 'install', '-y', 'taskwarrior']],
  ['dnf', ['sudo', 'dnf', 'install', '-y', 'task']],
];

/**
 * Pick the argv that installs Taskwarrior, given which package managers are
 * available (by name). Pure, so the choice is testable without a machine that
 * lacks Taskwarrior; `installedManagers()` supplies the real list. Null when
 * none of the managers we know is present.
 *
 * @param {string[]} available
 * @returns {string[] | null}
 */
export function pickTaskwarriorInstaller(available) {
  const present = new Set(available);
  const match = TASKWARRIOR_INSTALLERS.find(([manager]) => present.has(manager));
  return match ? match[1] : null;
}

/** The known package managers found on this PATH, for pickTaskwarriorInstaller. */
export function installedManagers(env = process.env) {
  const dirs = (env.PATH || '').split(delimiter).filter(Boolean);
  return TASKWARRIOR_INSTALLERS
    .map(([manager]) => manager)
    .filter((manager) => dirs.some((dir) => existsSync(join(dir, manager))));
}

/**
 * Assert the `task` binary exists and runs, returning its version.
 *
 * The companion to assertStoreReady one layer down: that one checks the store is
 * there, this one checks the program that reads it is. Without it the server
 * boots on a machine with no Taskwarrior, listens, and answers every request
 * with `spawn task ENOENT` — a message that names neither the dependency nor the
 * fix, at the moment furthest from the cause.
 */
export async function assertTaskwarriorInstalled(tasks) {
  try {
    return await tasks.version();
  } catch (err) {
    throw new Error(`${err.message}\n${TASKWARRIOR_INSTALL_HINT}`, { cause: err });
  }
}

/**
 * The block `setup.mjs --default` writes into `~/.taskrc` to make a store the
 * machine default, and `teardown.mjs` takes back out. Spelled here, once, so the
 * writer and the remover cannot drift apart — a renamed marker on one side would
 * otherwise leave the block stranded in the file forever.
 */
export const DEFAULT_ENTRYPOINT_MARKERS = Object.freeze({
  start: '# === tasks-app default entrypoint — added by setup.mjs ===',
  end: '# === end tasks-app default entrypoint ===',
});

/** One-line summary for startup logs and the installer's doctor output. */
export function describeStore(store) {
  return (
    `store ${store.tasksRoot} (${store.rootSource}) · taskrc ${store.taskrc} · ` +
    `app data ${store.appDataDir} (${store.appDataSource}) · sidecar ${store.sidecarPath}`
  );
}
