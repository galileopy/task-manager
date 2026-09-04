// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The ServiceSpec — one declarative description of the long-running server
// process, from which each platform adapter renders its native unit. This is the
// single place that answers "what runs, from where, with what environment"; the
// adapters only translate it into launchd/systemd/Windows syntax.
//
// Paths to CODE are derived from this module's own location (the server lives
// next to us, and ships with the checkout) — the one thing that is legitimately
// layout-relative. Paths to DATA and the runtime environment come through
// resolveStore(env), never from disk position: the same rule the rest of the app
// follows, and what lets the installer regenerate a correct unit after a move.

import { resolveStore } from '../../mcp/config.mjs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
// server/service -> server: the working dir and the entrypoint both live here.
const SERVER_DIR = resolve(HERE, '..');

// Kept as the default so re-installing does not orphan an already-running
// service under the old identity; override with SERVICE_LABEL.
export const DEFAULT_LABEL = 'com.galileo.current-tasks';
const DEFAULT_PORT = '1024';
// launchd/systemd start with a sparse PATH; a sane default lets the server find
// `node` children and tools even though TASK_BIN itself is absolute.
const DEFAULT_PATH = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin';

/**
 * Build the ServiceSpec from an environment.
 *
 * @param {Record<string,string|undefined>} env - read explicitly (never the
 *   ambient process.env implicitly), so the spec is a pure function of it and
 *   testable without a real store. `TASKS_ROOT` (via resolveStore) locates the
 *   data; `NODE_BIN`/`SERVICE_PATH`/`SERVICE_LABEL`/`PORT`/`WORKBENCH_DIR` tune
 *   the rest.
 */
export function buildServiceSpec(env = {}) {
  const store = resolveStore(env);
  return {
    label: env.SERVICE_LABEL || DEFAULT_LABEL,
    node: env.NODE_BIN || process.execPath,
    entry: join(SERVER_DIR, 'server.mjs'),
    workingDir: SERVER_DIR,
    watch: true,
    env: serviceEnv(env, store),
    logs: {
      out: join(SERVER_DIR, 'launchd.out.log'),
      err: join(SERVER_DIR, 'launchd.err.log'),
    },
    keepAlive: true,
    runAtLoad: true,
  };
}

// Exactly the variables the server reads (server/CLAUDE.md): PORT, the store
// resolution (TASK_BIN/TASKS_ROOT/TASKRC) plus our app data dir (TASKS_APP_DATA),
// the optional workbench mount, and a PATH for the sparse service environment.
// TASKS_APP_DATA is pinned because the launchd/systemd env has no HOME/XDG to
// resolve it from at boot. WORKBENCH_DIR is included only when set — the feature
// simply does not exist without it.
function serviceEnv(env, store) {
  const vars = {
    PORT: env.PORT || DEFAULT_PORT,
    TASK_BIN: store.taskBin,
    TASKS_ROOT: store.tasksRoot,
    TASKRC: store.taskrc,
    TASKS_APP_DATA: store.appDataDir,
  };
  if (env.WORKBENCH_DIR) vars.WORKBENCH_DIR = env.WORKBENCH_DIR;
  vars.PATH = env.SERVICE_PATH || DEFAULT_PATH;
  return vars;
}

/** The node argv that launches the server, shared by every adapter. */
export function launchArgv(spec) {
  return spec.watch
    ? [spec.node, '--watch', `--watch-path=${spec.entry}`, spec.entry]
    : [spec.node, spec.entry];
}
