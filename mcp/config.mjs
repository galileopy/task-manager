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
import { join } from 'node:path';

// Root precedence, first match wins. TASKS_ROOT is the deliberate answer;
// XDG_DATA_HOME is the Linux convention; ~/.tasks is the last resort so a bare
// `pnpm start` on a fresh machine still lands somewhere sane and writable.
const ROOT_ENV = 'TASKS_ROOT';
const XDG_ENV = 'XDG_DATA_HOME';
const HOME_ENV = 'HOME';

// Layout under the root. Kept here so the installer, setup and the server can't
// disagree about where the sidecar or the logs go.
const TASKRC_NAME = '.taskrc';
const DATA_DIR_NAME = '.task';
const SIDECAR_NAME = 'gtd-sidecar.json';
const LOGS_DIR_NAME = 'logs';

/**
 * Resolve the data root and every path under it.
 *
 * @param {Record<string,string|undefined>} env - the environment to read.
 * @returns {{
 *   tasksRoot: string, rootSource: string, taskrc: string, dataDir: string,
 *   sidecarPath: string, logsDir: string, taskBin: string,
 * }}
 *
 * `TASKRC` and `SIDECAR_PATH` override their derived paths — an existing
 * install can keep its store exactly where it is while everything else moves.
 */
export function resolveStore(env = {}) {
  const { tasksRoot, rootSource } = resolveRoot(env);
  const dataDir = join(tasksRoot, DATA_DIR_NAME);
  return {
    tasksRoot,
    rootSource,
    taskrc: env.TASKRC || join(tasksRoot, TASKRC_NAME),
    dataDir,
    sidecarPath: env.SIDECAR_PATH || join(dataDir, SIDECAR_NAME),
    logsDir: join(tasksRoot, LOGS_DIR_NAME),
    taskBin: env.TASK_BIN || 'task',
  };
}

function resolveRoot(env) {
  if (env[ROOT_ENV]) return { tasksRoot: env[ROOT_ENV], rootSource: ROOT_ENV };
  if (env[XDG_ENV]) return { tasksRoot: join(env[XDG_ENV], 'tasks'), rootSource: XDG_ENV };
  if (env[HOME_ENV]) return { tasksRoot: join(env[HOME_ENV], '.tasks'), rootSource: HOME_ENV };
  // No configuration and no HOME (a bare service-manager environment). Falling
  // back to the working directory is what coupled this to the checkout in the
  // first place, so refuse instead and let the caller be explicit.
  throw new Error(
    `Cannot locate the tasks data root: set ${ROOT_ENV} (no ${XDG_ENV} or ${HOME_ENV} in the environment).`,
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
    `Run \`pnpm setup\` to create a store there, or set ${ROOT_ENV} to the root that holds it.`;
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

/** One-line summary for startup logs and the installer's doctor output. */
export function describeStore(store) {
  return `root ${store.tasksRoot} (${store.rootSource}) · taskrc ${store.taskrc} · sidecar ${store.sidecarPath}`;
}
