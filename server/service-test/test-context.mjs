// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// createTestContext() — boots ONE real instance of the app for a spec file and
// returns the handles a spec needs. It:
//   1. creates a disposable Taskwarrior store (temp .taskrc + data dir),
//   2. constructs a TaskService pointed at it + a temp Sidecar,
//   3. builds the real Express app via createApp() and listens on an ephemeral
//      port (so files run parallel-safe, each on its own port + store),
//   4. connects a real MCP client over that server's /mcp transport,
//   5. points it at a fake glab (`withoutGlab` points it at none), so no spec
//      reaches the real GitLab.
//
// Returns { api, mcp, glab, config, reset, close }. `reset()` truncates the store
// between tests; `close()` tears everything down.

import { TaskService } from '../../mcp/services/TaskService.mjs';
import { createApp } from '../server.mjs';
import { Sidecar } from '../gtd/sidecar.mjs';
import { loadConfig } from './service-test.config.mjs';
import { createTestStore } from './test-store.mjs';
import { TestApiService } from './test-api-service.mjs';
import { TestMcpClient } from './test-mcp-client.mjs';
import { createFakeGlab } from './fakes/fake-glab.mjs';

// On the address the clients dial. A wildcard bind (`::`) can be handed a port
// another process already holds on 127.0.0.1 — macOS allows both — and the
// clients' requests then reach that process instead of the app.
const HOST = '127.0.0.1';

function listen(app) {
  return new Promise((resolveListen) => {
    const server = app.listen(0, HOST, () => resolveListen(server));
  });
}

export async function createTestContext({ taskrcExtra, withoutGlab = false } = {}) {
  const config = loadConfig();
  const store = await createTestStore({ taskBin: config.taskBin, taskrcExtra });
  const glab = await createFakeGlab();
  const glabBin = withoutGlab ? '/nonexistent/glab' : glab.bin;

  const tasks = new TaskService({ taskBin: config.taskBin, taskrc: store.taskrc, glabBin });
  const sidecar = new Sidecar(store.sidecarPath);

  const app = createApp({ tasks, sidecar });
  const server = await listen(app);
  const baseUrl = `http://${HOST}:${server.address().port}`;

  const api = new TestApiService(baseUrl);
  const mcp = await connectOrRelease(baseUrl, { server, sidecar, store, glab });

  return {
    api,
    mcp,
    glab,
    config,
    seed: (args) => store.seed(args),
    // Reset both stores between tests: the Taskwarrior data dir AND the sidecar
    // (one long-lived instance per file, so its rows must be wiped explicitly).
    reset: async () => {
      await store.reset();
      await sidecar.clear();
    },
    async close() {
      await mcp.close();
      await release({ server, sidecar, store, glab });
    },
  };
}

// A failed connect leaves the spec with no context, so its after() hook has
// nothing to close. Release what is already open, or the listening server
// keeps the spec's process alive and the run never ends.
async function connectOrRelease(baseUrl, resources) {
  try {
    return await TestMcpClient.connect(baseUrl);
  } catch (err) {
    await release(resources);
    throw err;
  }
}

async function release({ server, sidecar, store, glab }) {
  sidecar.close();
  await new Promise((res) => server.close(res));
  await store.destroy();
  await glab.destroy();
}
