// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Linux systemd adapter — renders the ServiceSpec into a user unit and drives it
// through `systemctl --user`. A user unit (not system) keeps it in the same
// permission domain as the launchd LaunchAgent: no root, per-user.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile, mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { launchArgv } from '../spec.mjs';

const execFileAsync = promisify(execFile);

export const PLATFORM = 'linux';

export function unitPath(spec) {
  return join(homedir(), '.config', 'systemd', 'user', `${spec.label}.service`);
}

export function renderSystemd(spec) {
  const env = Object.entries(spec.env).map(([k, v]) => `Environment=${k}=${v}`);
  return [
    '[Unit]',
    `Description=${spec.label}`,
    'After=network.target',
    '',
    '[Service]',
    `ExecStart=${launchArgv(spec).join(' ')}`,
    `WorkingDirectory=${spec.workingDir}`,
    ...env,
    `StandardOutput=append:${spec.logs.out}`,
    `StandardError=append:${spec.logs.err}`,
    spec.keepAlive ? 'Restart=always' : 'Restart=no',
    '',
    '[Install]',
    'WantedBy=default.target',
    '',
  ].join('\n');
}

export async function install(spec) {
  const path = unitPath(spec);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, renderSystemd(spec), 'utf8');
  await systemctl(['daemon-reload']);
  await systemctl(['enable', '--now', `${spec.label}.service`]);
  return path;
}

export async function uninstall(spec) {
  await systemctl(['disable', '--now', `${spec.label}.service`]).catch(() => {});
  return unitPath(spec);
}

export function status(spec) {
  return systemctl(['status', `${spec.label}.service`]).then((o) => o, (e) => e.message);
}

function systemctl(args) {
  return execFileAsync('systemctl', ['--user', ...args], { encoding: 'utf8' }).then((r) => r.stdout);
}
