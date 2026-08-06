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
import { contractStatus, SOURCE, CONTRACT_KEYS, MARKER_START, CONTRACT_VERSION } from '@task-manager/mcp/contract';

// Exactly the contract keys a vanilla Taskwarrior 3.x already reports as set.
const TW_DEFAULTED = [
  'urgency.user.tag.next.coefficient',
  'urgency.uda.priority.H.coefficient',
  'urgency.uda.priority.M.coefficient',
  'urgency.uda.priority.L.coefficient',
];
const showOf = (keys) => keys.map((k) => `${k}=x`).join('\n') + '\n';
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
