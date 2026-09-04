// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// A fresh install, rehearsed end to end, with NO gtd plugin present. This is the
// quickstart path from the README: point the two data homes at temp dirs, run
// `pnpm run setup`, then boot the real app on the store setup just created and drive
// it. It proves the whole portability chain in one go — config resolution, the
// contract install, app-data provisioning, and that the app serves against a
// store WE configured (source: app), with no plugin ever installed.
//
// Distinct from the other setup/dashboard specs, which use the in-memory test
// store: here the store is whatever `setup.mjs` produced on a bare machine.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveStore, assertStoreReady } from '../../mcp/config.mjs';
import { TaskService } from '../../mcp/services/TaskService.mjs';
import { SOURCE } from '../../mcp/contract.mjs';
import { createApp } from '../server.mjs';
import { Sidecar } from '../gtd/sidecar.mjs';
import { loadConfig } from './service-test.config.mjs';
import { TestApiService } from './test-api-service.mjs';

const execFileAsync = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SETUP = resolve(HERE, '..', '..', 'mcp', 'setup.mjs');

describe('a fresh install with no gtd plugin present', () => {
  const { taskBin } = loadConfig();
  let dir, env, store, server, api;

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'tasks-fresh-'));
    // The environment a fresh machine would have: the two data homes pointed at
    // disposable dirs, TASK_BIN, and HOME (the `task` binary needs one). No plugin
    // is present — this temp store has never seen /gtd:init.
    env = {
      TASKS_ROOT: join(dir, 'store'),
      TASKS_APP_DATA: join(dir, 'appdata'),
      TASK_BIN: taskBin,
      PATH: process.env.PATH,
      HOME: process.env.HOME,
    };

    // 1. Run setup exactly as a user would (`pnpm run setup`), as a child process.
    await execFileAsync(process.execPath, [SETUP], { encoding: 'utf8', env });

    // 2. Boot the real app on the store setup just created — the same wiring the
    //    production entrypoint uses.
    store = assertStoreReady(resolveStore(env)); // throws if setup left it unbootable
    const tasks = new TaskService({ taskBin: store.taskBin, taskrc: store.taskrc });
    const sidecar = new Sidecar(store.sidecarPath, { legacyPath: store.legacySidecarPath });
    const app = createApp({ tasks, sidecar });
    server = await new Promise((res) => {
      const s = app.listen(0, () => res(s));
    });
    api = new TestApiService(`http://127.0.0.1:${server.address().port}`);
  });

  after(async () => {
    if (server) await new Promise((res) => server.close(res));
    await rm(dir, { recursive: true, force: true });
  });

  it('setup provisions both homes and configures the contract as our own source', async () => {
    assert.equal(existsSync(store.taskrc), true, 'taskrc created');
    assert.equal(existsSync(store.dataDir), true, 'Taskwarrior data dir created');
    assert.equal(existsSync(store.sidecarPath), true, 'sidecar seeded in the app data dir');
    // our state is NOT inside the Taskwarrior data dir
    assert.equal(store.sidecarPath.startsWith(store.dataDir), false);

    const { status, body } = await api.contract();
    assert.equal(status, 200);
    assert.equal(body.satisfied, true, `contract not satisfied, missing: ${body.missing}`);
    assert.equal(body.source, SOURCE.APP, 'contract configured by us, with no plugin present');
  });

  it('serves the dashboard, and a captured task lands in it', async () => {
    assert.equal((await api.dashboard()).status, 200);

    const add = await api.capture('first light');
    assert.equal(add.status, 201);
    const uuid = add.body.id;
    assert.ok(uuid, 'capture returned a task id');
    assert.equal((await api.next(uuid)).status, 200, 'promoted to next');

    const { body } = await api.dashboard();
    assert.equal(body.states.next.some((t) => t.uuid === uuid), true, 'task appears in the next bucket');
  });

  it('serves sidecar-backed settings (the app-data half works)', async () => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/settings`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).inboxAgeThresholdDays, 7, 'default sidecar settings served');
  });
});
