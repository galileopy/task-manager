// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Contract source detection — telling apart WHO configured a store: us (our
// marker block), the gtd plugin (its report signal), something external (a
// hand-rolled rc), or nobody yet (a fresh store).
//
// The defect this pins: a fresh store is NOT blank as far as `task _show` is
// concerned — Taskwarrior ships a few of our contract keys as built-in defaults
// (the `next` special-tag boost and the priority coefficients). detectSource
// used to answer NONE only when EVERY contract key was missing, so those few
// defaults tipped a brand-new store into `external`. The fix diffs against a
// vanilla baseline (`task rc:/dev/null _show`) instead of a hand-kept list.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  contractStatus,
  replaceMarkedBlock,
  SOURCE,
  CONTRACT_BLOCK,
  CONTRACT_KEYS,
  CONTRACT_VALUES,
  CONTRACT_MARKERS,
  MARKER_START,
  MARKER_END,
  CONTRACT_VERSION,
} from '../../mcp/contract.mjs';

// Exactly the contract keys a vanilla Taskwarrior 3.x already reports as set.
const TW_DEFAULTED = [
  'urgency.user.tag.next.coefficient',
  'urgency.uda.priority.H.coefficient',
  'urgency.uda.priority.M.coefficient',
  'urgency.uda.priority.L.coefficient',
];
// Each key at the contract's own value, so a store built this way is satisfied.
const showOf = (keys) => keys.map((k) => `${k}=${CONTRACT_VALUES[k]}`).join('\n') + '\n';
const BASELINE = showOf(TW_DEFAULTED); // what `task rc:/dev/null _show` reports
const ALL_KEYS = showOf(CONTRACT_KEYS);
const APP_TASKRC = `${MARKER_START}\n# contract-version=${CONTRACT_VERSION}\n`;

describe('contract source detection against the Taskwarrior baseline', () => {
  it('a fresh store — only Taskwarrior defaults set — reads as none, not external', () => {
    const status = contractStatus({ show: BASELINE, baseline: BASELINE, taskrc: '' });
    assert.equal(status.source, SOURCE.NONE);
    assert.equal(status.satisfied, false);
  });

  it('the Taskwarrior-defaulted keys alone never tip a store past none', () => {
    // A store that happens to also carry, say, only the `next` boost is still fresh.
    const status = contractStatus({ show: showOf(['urgency.user.tag.next.coefficient']), baseline: BASELINE, taskrc: '' });
    assert.equal(status.source, SOURCE.NONE);
  });

  it('our marker block in the taskrc reads as app', () => {
    const status = contractStatus({ show: ALL_KEYS, baseline: BASELINE, taskrc: APP_TASKRC });
    assert.equal(status.source, SOURCE.APP);
    assert.equal(status.satisfied, true);
  });

  it('contract keys beyond the baseline plus the plugin report signal read as plugin', () => {
    const show = `${ALL_KEYS}report.in.filter=status:pending limit:page (+in)\n`;
    const status = contractStatus({ show, baseline: BASELINE, taskrc: '' });
    assert.equal(status.source, SOURCE.PLUGIN);
  });

  it('contract keys beyond the baseline with no marker and no plugin signal read as external', () => {
    const status = contractStatus({ show: ALL_KEYS, baseline: BASELINE, taskrc: '' });
    assert.equal(status.source, SOURCE.EXTERNAL);
  });
});

// From gtd 0.13.0 the plugin's own snippet carries OUR marker too — that is the
// point of the shared contract, and it is what keeps either install order down
// to one block. But it means "the marker is present" no longer identifies the
// app: a plugin-configured store matched the marker test and reported
// source:app, and the SOURCE.PLUGIN branch below it became unreachable.
//
// What actually distinguishes them is WHERE the block sits. gtd:init wraps
// everything it appends in its own `# === GTD Configuration ... ===` fence, so a
// plugin-written contract block is INSIDE that fence and an app-written one is
// not — even when both artifacts have run against the same store.
describe('contract source detection when the plugin writes our marker too', () => {
  const PLUGIN_OPEN = '# === GTD Configuration — added by gtd:init ===';
  const PLUGIN_CLOSE = '# === end GTD Configuration ===';
  const contractBlock = `${MARKER_START}\n# contract-version=${CONTRACT_VERSION}\n${MARKER_END}\n`;
  const pluginReports = 'report.in.filter=status:pending limit:page (+in)\n';
  const SHOW_WITH_REPORTS = `${ALL_KEYS}${pluginReports}`;

  // gtd:init ran alone: its fence wraps the whole snippet, contract block included.
  const pluginFirst = `${PLUGIN_OPEN}\n${pluginReports}${contractBlock}${PLUGIN_CLOSE}\n`;

  // pnpm run setup ran alone: our block, no plugin fence anywhere.
  const appOnly = contractBlock;

  // Both ran. The app wrote the contract block; gtd:init then spliced the
  // contract portion out of its own append, so its fence holds only its reports.
  const appThenPlugin = `${contractBlock}${PLUGIN_OPEN}\n${pluginReports}${PLUGIN_CLOSE}\n`;

  it('a plugin-configured store reads as plugin, not app', () => {
    const status = contractStatus({ show: SHOW_WITH_REPORTS, baseline: BASELINE, taskrc: pluginFirst });
    assert.equal(status.source, SOURCE.PLUGIN);
    assert.equal(status.satisfied, true, 'still a satisfied contract either way');
  });

  it('an app-configured store still reads as app', () => {
    const status = contractStatus({ show: ALL_KEYS, baseline: BASELINE, taskrc: appOnly });
    assert.equal(status.source, SOURCE.APP);
  });

  it('with both installed, the contract belongs to whoever wrote that block', () => {
    const status = contractStatus({ show: SHOW_WITH_REPORTS, baseline: BASELINE, taskrc: appThenPlugin });
    assert.equal(status.source, SOURCE.APP, 'the block sits outside the plugin fence');
  });

  it('a pre-0.13.0 plugin store — reports, no marker at all — still reads as plugin', () => {
    const status = contractStatus({ show: SHOW_WITH_REPORTS, baseline: BASELINE, taskrc: '' });
    assert.equal(status.source, SOURCE.PLUGIN);
  });

  it('reads the version off a plugin-written block', () => {
    const status = contractStatus({ show: SHOW_WITH_REPORTS, baseline: BASELINE, taskrc: pluginFirst });
    assert.equal(status.installedVersion, CONTRACT_VERSION);
  });
});

// A key can be set and still be wrong: a store setting a contract key to its own
// value (a someday coefficient that ranks parked tasks otherwise, say) declares
// every key, yet behaves otherwise — reading it as satisfied would leave setup
// with nothing to do.
//
// The flow stages are the exception. They are the user's, so the contract only
// defaults them (`# user-tunable`): a store with its own stage list, or its own
// blocker for a stage, is satisfied.
describe('contract values, not just keys', () => {
  // Spelled here rather than imported: the oracle must not be the list under test.
  const TUNABLE = ['uda.flowstage.values', 'flowstage.dispatched.waitingon', 'flowstage.in-review.waitingon'];

  for (const key of CONTRACT_KEYS) {
    const tunable = TUNABLE.includes(key);
    it(`a store setting ${key} to its own value ${tunable ? 'is satisfied' : 'is not satisfied, and names the key'}`, () => {
      const escaped = key.replace(/[.]/g, '\\.');
      const show = ALL_KEYS.replace(new RegExp(`^${escaped}=.*$`, 'm'), `${key}=user-own-value`);

      const status = contractStatus({ show, baseline: BASELINE, taskrc: APP_TASKRC });

      assert.equal(status.satisfied, tunable);
      assert.deepEqual(status.missing, []);
      assert.deepEqual(status.mismatched, tunable ? [] : [key]);
    });
  }

  it('a store with its own stages and blockers is satisfied', () => {
    const ownFlow = ALL_KEYS
      .replace(/^uda\.flowstage\.values=.*$/m, 'uda.flowstage.values=todo,doing,done')
      .replace(/^flowstage\.dispatched\.waitingon=.*$/m, 'flowstage.dispatched.waitingon=');

    const status = contractStatus({ show: ownFlow, baseline: BASELINE, taskrc: APP_TASKRC });

    assert.equal(status.satisfied, true);
    assert.deepEqual(status.mismatched, []);
  });

  it('a store at the contract values has nothing mismatched', () => {
    const status = contractStatus({ show: ALL_KEYS, baseline: BASELINE, taskrc: APP_TASKRC });

    assert.deepEqual(status.mismatched, []);
  });
});

// The in-place upgrade's file surgery: swap the marker block for the current
// one and leave every other byte of the taskrc alone.
describe('replacing the contract block in place', () => {
  const OLD = `${MARKER_START}\n# contract-version=3\nuda.flowstage.values=inbox\n${MARKER_END}`;
  const NEW = `${MARKER_START}\n# contract-version=4\nuda.flowstage.values=queued\n${MARKER_END}\n`;

  it('swaps the block and keeps what surrounds it', () => {
    const text = `data.location=/x\n\n${OLD}\n\n# mine\nreport.x.filter=+y\n`;

    const result = replaceMarkedBlock(text, CONTRACT_MARKERS, NEW);

    assert.equal(result.replaced, true);
    assert.equal(result.text, `data.location=/x\n\n${NEW}\n# mine\nreport.x.filter=+y\n`);
  });

  it('swaps a block that ends the file without a trailing newline', () => {
    const result = replaceMarkedBlock(`a=1\n${OLD}`, CONTRACT_MARKERS, NEW);

    assert.equal(result.text, `a=1\n${NEW}`);
  });

  it('reports a file with no block, and one whose block never ends, untouched', () => {
    assert.deepEqual(replaceMarkedBlock('a=1\n', CONTRACT_MARKERS, NEW), { text: 'a=1\n', replaced: false, unterminated: false });
    const open = `a=1\n${MARKER_START}\nb=2\n`;
    assert.deepEqual(replaceMarkedBlock(open, CONTRACT_MARKERS, NEW), { text: open, replaced: false, unterminated: true });
  });
});

// The plugin ships its own copy of the contract block, and the two must agree
// key for key and value for value — a store configured by either has to accept
// the same writes. Same repo, same commit: this is where drift would show.
describe('the plugin snippet carries the same contract', () => {
  const HERE = dirname(fileURLToPath(import.meta.url));
  const PLUGIN_SNIPPET = resolve(HERE, '..', '..', '.claude-plugins', 'plugins', 'task', 'scripts', 'taskrc-snippet');
  const pluginText = readFileSync(PLUGIN_SNIPPET, 'utf8');
  const blockOf = (text) => text.slice(text.indexOf(MARKER_START), text.indexOf(MARKER_END));
  const settingsOf = (block) =>
    Object.fromEntries(
      block
        .split('\n')
        .map((line) => /^([a-z][\w.]*)=(.*)$/.exec(line.trim()))
        .filter(Boolean)
        .map(([, key, value]) => [key, value]),
    );

  it('at the same contract version', () => {
    const [, version] = /^# contract-version=(\d+)$/m.exec(blockOf(pluginText)) ?? [];

    assert.equal(Number(version), CONTRACT_VERSION);
  });

  it('with the same keys at the same values', () => {
    assert.deepEqual(settingsOf(blockOf(pluginText)), settingsOf(CONTRACT_BLOCK));
  });
});
