// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// macOS launchd adapter — renders the ServiceSpec into a LaunchAgent plist and
// drives it through launchctl. Reproduces the semantics of the hand-written
// com.galileo.current-tasks.plist: --watch on the entry, KeepAlive + RunAtLoad,
// the same environment, logs beside the working dir.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile, mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { launchArgv } from '../spec.mjs';

const execFileAsync = promisify(execFile);

export const PLATFORM = 'darwin';

export function unitPath(spec) {
  return join(homedir(), 'Library', 'LaunchAgents', `${spec.label}.plist`);
}

export function renderLaunchd(spec) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    keyString('Label', spec.label),
    array('ProgramArguments', launchArgv(spec)),
    keyString('WorkingDirectory', spec.workingDir),
    dictBlock('EnvironmentVariables', spec.env),
    keyBool('RunAtLoad', spec.runAtLoad),
    keyBool('KeepAlive', spec.keepAlive),
    keyString('StandardOutPath', spec.logs.out),
    keyString('StandardErrorPath', spec.logs.err),
    '</dict>',
    '</plist>',
    '',
  ].join('\n');
}

export async function install(spec) {
  const path = unitPath(spec);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, renderLaunchd(spec), 'utf8');
  const domain = `gui/${process.getuid()}`;
  await launchctl(['bootout', domain, path]).catch(() => {}); // ignore "not loaded"
  await launchctl(['bootstrap', domain, path]);
  return path;
}

export async function uninstall(spec) {
  await launchctl(['bootout', `gui/${process.getuid()}`, unitPath(spec)]).catch(() => {});
  return unitPath(spec);
}

export function status(spec) {
  return launchctl(['print', `gui/${process.getuid()}/${spec.label}`]).then((o) => o, (e) => e.message);
}

function launchctl(args) {
  return execFileAsync('launchctl', args, { encoding: 'utf8' }).then((r) => r.stdout);
}

// --- plist fragments ---
function keyString(key, value) {
  return `    <key>${key}</key>\n    <string>${xml(value)}</string>`;
}
function keyBool(key, value) {
  return `    <key>${key}</key>\n    <${value ? 'true' : 'false'}/>`;
}
function array(key, values) {
  const items = values.map((v) => `        <string>${xml(v)}</string>`).join('\n');
  return `    <key>${key}</key>\n    <array>\n${items}\n    </array>`;
}
function dictBlock(key, obj) {
  const entries = Object.entries(obj)
    .map(([k, v]) => `        <key>${k}</key>\n        <string>${xml(v)}</string>`)
    .join('\n');
  return `    <key>${key}</key>\n    <dict>\n${entries}\n    </dict>`;
}

// A path or value could contain & or < ; an unescaped one makes the plist
// invalid XML and launchd rejects the whole file.
function xml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
