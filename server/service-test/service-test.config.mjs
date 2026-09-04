// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Harness config for the service tests. Read through here, never from
// process.env in a spec. The schema hard-fails unless NODE_ENV=test, so neither
// the test process nor the served instance it boots can run against dev/prod
// state — the environment guard the Service Test Best Practices require.

const TEST_ENV = 'test';

// Homebrew default matches the launchd service's TASK_BIN; override with
// TASK_BIN for a different Taskwarrior install.
const DEFAULT_TASK_BIN = '/opt/homebrew/bin/task';

export function loadConfig(env = process.env) {
  if (env.NODE_ENV !== TEST_ENV) {
    throw new Error(
      `service tests refuse to run unless NODE_ENV=test (got ${JSON.stringify(env.NODE_ENV)})`,
    );
  }
  return Object.freeze({
    taskBin: env.TASK_BIN || DEFAULT_TASK_BIN,
  });
}
