#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Service installer CLI. Picks the adapter for the current platform, builds the
// ServiceSpec from the environment, and runs one of:
//
//   print       render the native unit to stdout and exit (writes nothing)
//   install     write the unit and load/enable it
//   uninstall   unload/disable and forget it
//   status      report what the platform knows about it
//
// The unit captures the environment it is rendered from, so resolve a non-default
// store explicitly on the CLI — a plain shell exports no TASKS_ROOT, so pass it
// (TASKS_ROOT=... pnpm service install) or resolution falls through to $HOME,
// i.e. Taskwarrior's own defaults (~/.taskrc + ~/.task). Same rule as
// `pnpm run setup`.

import { buildServiceSpec } from './spec.mjs';
import * as launchd from './adapters/launchd.mjs';
import * as systemd from './adapters/systemd.mjs';
import * as windows from './adapters/windows.mjs';

const ADAPTERS = {
  darwin: { ...launchd, render: launchd.renderLaunchd },
  linux: { ...systemd, render: systemd.renderSystemd },
  win32: { ...windows, render: windows.renderWindows },
};

const COMMANDS = new Set(['print', 'install', 'uninstall', 'status']);
const log = (m) => console.log(m);
const fail = (m) => { console.error(`\n✗ ${m}`); process.exit(1); };

async function main() {
  const command = process.argv[2] || 'print';
  if (!COMMANDS.has(command)) {
    fail(`Unknown command "${command}". Use one of: ${[...COMMANDS].join(', ')}.`);
  }
  const adapter = ADAPTERS[process.platform];
  if (!adapter) fail(`Unsupported platform "${process.platform}".`);

  const spec = buildServiceSpec(process.env);
  await run(command, adapter, spec);
}

async function run(command, adapter, spec) {
  if (command === 'print') return log(adapter.render(spec));
  if (command === 'status') return log(await adapter.status(spec));
  if (command === 'install') {
    const path = await adapter.install(spec);
    log(`✓ Installed ${spec.label} → ${path}`);
    log(`  Serving on http://localhost:${spec.env.PORT} (data: ${spec.env.TASKS_ROOT})`);
    return;
  }
  if (command === 'uninstall') {
    log(`✓ Uninstalled ${spec.label} (${await adapter.uninstall(spec)})`);
  }
}

main().catch((err) => fail(err.message));
