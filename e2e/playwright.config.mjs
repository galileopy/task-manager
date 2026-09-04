// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { defineConfig, devices } from '@playwright/test';

// The E2E suite boots the REAL app (createApp) against a disposable Taskwarrior
// store, launched by e2e/start-test-server.mjs on a high, non-production port.
// The production launchd service is on a different port entirely and is never
// touched: the test server points TASKRC/SIDECAR_PATH at a temp dir it creates
// and destroys. See prompts/e2e-suite/PLAN.md for the isolation invariants.

// High, explicitly-chosen test port (never the production service port). The
// test server binds this and Playwright waits on it before running specs.
const PORT = 4199;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './specs',
  // Keep run artifacts under e2e/ (gitignored there) so they never litter the
  // workspace root and git status stays clean.
  outputDir: './test-results',
  // One worker: the webServer is a single process backed by one scratch store,
  // and each test cleans the store in beforeEach (see helpers/store.mjs). Serial
  // execution keeps that cleanup deterministic and parallel-safe by construction.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'node e2e/start-test-server.mjs',
    url: baseURL,
    reuseExistingServer: false,
    // cwd is the workspace root so the relative path to start-test-server.mjs
    // resolves and the workspace package imports work.
    cwd: new URL('..', import.meta.url).pathname,
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 60_000,
  },
});
