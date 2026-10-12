// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The Playwright webServer entrypoint. Boots ONE real instance of the app
// (createApp — the same Express app the production service runs) against a
// disposable Taskwarrior store, on a high test port. This is the structural
// isolation guarantee: the store is a fresh temp dir created here and destroyed
// on shutdown, so the suite can never touch the real store even if misconfigured
// — there is no real-store fallback path in this file.
//
// Store creation reuses server/service-test/test-store.mjs (createTestStore),
// the same helper the service-test harness uses, so the temp .taskrc carries the
// exact UDA snippet `npm run setup` installs and modify()/PATCH attributes
// resolve as in production.

// Bare @task-manager/* specifiers only resolve from inside a workspace package; e2e/
// is not one, so we import TaskService by its committed path. createApp and the
// rest are relative already; createApp's own @task-manager/* imports resolve fine
// because server.mjs lives in the `server` package.
import { TaskService } from '../mcp/services/TaskService.mjs';
import { createApp } from '../server/server.mjs';
import { Sidecar } from '../server/gtd/sidecar.mjs';
import { createTestStore } from '../server/service-test/test-store.mjs';
import { createFakeGlab } from '../server/service-test/fakes/fake-glab.mjs';

// High, explicitly-chosen test port — matches playwright.config.mjs baseURL.
// Never the production service port.
const PORT = Number(process.env.PORT || 4199);

const store = await createTestStore();
// GitLab as the flow header reads it: the e2e specs annotate these MRs.
const glab = await createFakeGlab({
  'projects/acme%2Fapp/merge_requests/7/approvals': { approvals_required: 2, approvals_left: 1 },
  'projects/acme%2Fapp/merge_requests/8/approvals': { approvals_required: 1, approvals_left: 0 },
});

const tasks = new TaskService({ taskrc: store.taskrc, glabBin: glab.bin });
const sidecar = new Sidecar(store.sidecarPath);
const app = createApp({ tasks, sidecar });

const server = app.listen(PORT, () => {
  // The ready line for the logs. Playwright itself waits on the HTTP url, not
  // this string, but it makes a failed boot legible in stdout.
  console.log(`e2e test server on http://localhost:${PORT} (store: ${store.taskrc})`);
});

async function shutdown() {
  await new Promise((res) => server.close(res));
  await store.destroy();
  await glab.destroy();
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
