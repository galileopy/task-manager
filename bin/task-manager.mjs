#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The one entrypoint the published package installs. Each subcommand is one of
// the scripts the checkout already runs through pnpm; this file only maps the
// name to the script and hands the remaining argv through unchanged, so
// `task-manager setup --default` and `pnpm run setup:default` are the same run.
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const COMMANDS = {
  setup: { script: 'mcp/setup.mjs', help: 'install the Taskwarrior contract + provision app data (idempotent; --default makes the store the machine default)' },
  teardown: { script: 'mcp/teardown.mjs', help: 'remove what setup wrote (--dry-run to preview)' },
  service: { script: 'server/service/service.mjs', help: 'print | install | status | uninstall the background service (PORT=1024)' },
  start: { script: 'server/server.mjs', help: 'run the app once in the foreground (http://localhost:4173; PORT overrides)' },
  mcp: { script: 'mcp/bin.mjs', help: 'the stdio MCP server, for `claude mcp add tasks -- task-manager mcp`' },
  doctor: { script: 'doctor.mjs', help: 'one health report: node, Taskwarrior, store, contract, app data, service, liveness' },
};

function usage() {
  const width = Math.max(...Object.keys(COMMANDS).map((c) => c.length));
  const lines = Object.entries(COMMANDS).map(([name, { help }]) => `  ${name.padEnd(width)}  ${help}`);
  return ['Usage: task-manager <command> [args]', '', ...lines, ''].join('\n');
}

// `service install` writes a unit that points at THIS checkout's server.mjs, so
// it must be run from a permanent install (`npm i -g`, brew), never from the
// npx cache, which npm prunes.
function assertPermanentInstall(command, args) {
  if (command !== 'service' || args[0] !== 'install') return;
  if (!/[\\/]_npx[\\/]/.test(ROOT)) return;
  console.error('✗ `service install` from an npx cache would register a unit that npm can prune.');
  console.error('  Install permanently first: npm install -g @galileopy/task-manager (or brew install galileopy/tap/task-manager).');
  process.exit(1);
}

const [command, ...args] = process.argv.slice(2);
if (!command || command === '--help' || command === '-h') {
  console.log(usage());
  process.exit(command ? 0 : 1);
}
const target = COMMANDS[command];
if (!target) {
  console.error(`✗ Unknown command "${command}".\n\n${usage()}`);
  process.exit(1);
}
assertPermanentInstall(command, args);

const child = spawn(process.execPath, [join(ROOT, target.script), ...args], { stdio: 'inherit', cwd: ROOT });
child.on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 0));
