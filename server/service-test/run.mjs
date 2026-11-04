// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The service-test entrypoint (`pnpm test`), wrapping `node --test` to close a
// false-green hole in it.
//
// A spec whose `describe` callback THROWS while the suite is being built — a
// missing import, a typo'd identifier, anything that runs at construction time
// rather than inside an `it` — never registers its tests. Node prints the stack
// and emits `not ok` for that suite in the TAP stream, but does NOT count it:
// the run reports `# fail 0` and **exits 0**. Verified on Node 22.20.0. So the
// whole file silently drops out of coverage while `pnpm test` says green, which
// is the one direction a test signal must never fail in — and the implementation
// loop in CLAUDE.md leans on "the suite must stay green" after every refactor.
//
// The fix uses the signal Node does emit. Two reporters run at once: `spec` to
// stdout so the output a human reads is unchanged, and `tap` to a pipe we scan
// for top-level `not ok` lines. If one appears and Node still exited 0, we fail
// the run and name the suites, so a spec that never ran can't pass for one that
// did.

import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const TEST_GLOB = 'service-test/**/*.service-spec.mjs';
// TAP marks a failed point as `not ok <n> - <name>`; nested ones are indented.
// Only column-0 matches are suites/tests at the top level of the run.
const TOP_LEVEL_NOT_OK = /^not ok \d+ - (.*)$/gm;
// node --test has no default timeout, so one wait that never settles stalled
// the whole run silently for as long as nobody noticed. With a bound, it fails
// as the test that hung — test bodies, hooks and a leaked handle alike. The
// bound also applies to each spec FILE as a whole, and the slowest (the flow
// board) take ~30s on a loaded machine, so it sits well above that.
const TEST_TIMEOUT_MS = 120_000;

// A real file, not a pipe: Node fsyncs a reporter destination on close, and a
// pipe answers EINVAL (macOS).
const scratch = await mkdtemp(join(tmpdir(), 'service-test-'));
const tapPath = join(scratch, 'run.tap');

const code = await new Promise((resolve) => {
  const child = spawn(
    process.execPath,
    [
      '--test',
      `--test-timeout=${TEST_TIMEOUT_MS}`,
      '--test-reporter=spec',
      '--test-reporter-destination=stdout',
      '--test-reporter=tap',
      `--test-reporter-destination=${tapPath}`,
      TEST_GLOB,
    ],
    { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'test' } },
  );
  child.on('exit', (c) => resolve(c ?? 1));
});

const tap = await readFile(tapPath, 'utf8').catch(() => '');
await rm(scratch, { recursive: true, force: true });
const failed = [...tap.matchAll(TOP_LEVEL_NOT_OK)].map((m) => m[1]);

// Node already failed the run: its own report stands, nothing to add.
if (code !== 0) process.exit(code);

if (failed.length) {
  console.error(
    `\n✗ ${failed.length} suite(s) reported "not ok" but node --test exited 0 — ` +
      'they threw while being built, so their tests never ran:\n' +
      failed.map((name) => `    - ${name}`).join('\n') +
      '\n  Look for a missing import or a typo at the top level of the describe callback.\n',
  );
  process.exit(1);
}
