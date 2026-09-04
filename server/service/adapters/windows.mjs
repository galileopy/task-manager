// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Windows adapter — render-only. There is no Windows box in this project's loop
// to test an actual install against, so rather than ship an untested
// schtasks/nssm install path that might half-work, we render the equivalent
// command and refuse to install, telling the user exactly what to run. Honest
// beats plausible-but-unverified.

import { launchArgv } from '../spec.mjs';

export const PLATFORM = 'win32';

export function renderWindows(spec) {
  const cmd = launchArgv(spec).map((a) => (a.includes(' ') ? `"${a}"` : a)).join(' ');
  const env = Object.entries(spec.env).map(([k, v]) => `set ${k}=${v}`);
  return [
    `:: ${spec.label} — run from ${spec.workingDir}`,
    ...env,
    cmd,
    '',
    ':: To run it as a background service, wrap the above with a supervisor such',
    ':: as nssm (https://nssm.cc): `nssm install ' + spec.label + '`.',
    '',
  ].join('\r\n');
}

export function install() {
  throw new Error(
    'Automated Windows install is not supported. Run `service print` to get a runnable command,\n' +
      'and wrap it with a supervisor (e.g. nssm) to run it in the background.',
  );
}

export function uninstall() {
  throw new Error('Automated Windows uninstall is not supported — remove the supervisor entry you created.');
}

export function status() {
  throw new Error('Automated Windows status is not supported.');
}
