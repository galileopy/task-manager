// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The .taskrc contract — the Taskwarrior configuration this app owns.
//
// Two publicly published artifacts share one Taskwarrior store: this app (web +
// MCP) and the `gtd` Claude Code plugin (skills). They are companions — either
// may be installed first, neither requires the other — so the config they both
// depend on has to be a contract rather than two hand-kept copies that happen to
// agree.
//
// We own what we use. The contract is exactly the config the app's own behaviour
// depends on, and `taskrc.contract-snippet` is its single spelling: the UDAs
// TaskService.modify()/PATCH set, and the urgency coefficients TaskService.list()
// and the dashboard sort rank by. Reports, contexts, aliases and the theme are
// the plugin's — only its skills read them, so they are not ours to declare.
//
// Nothing here re-spells the snippet. The required key list is PARSED from it,
// so adding a line to the snippet extends the contract and no second list can go
// stale behind it.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SNIPPET_PATH = join(HERE, 'taskrc.contract-snippet');

// The block's delimiters. The version rides on the opening marker so a store can
// be read back: whoever wrote the block said which contract they were writing.
export const MARKER_START = '# === gtd-taskrc-contract ===';
export const MARKER_END = '# === end gtd-taskrc-contract ===';
const VERSION_KEY = '# contract-version=';
// The key on the next line must be set, but any value satisfies it: the flow
// stages are the user's.
const TUNABLE_MARK = '# user-tunable';
// A key may carry a hyphen: a flow stage's name is part of its blocker key.
const SETTING_LINE = /^([a-z][\w.-]*)=(.*)$/;

// Who configured the store.
export const SOURCE = Object.freeze({
  // Our marker block is in the file.
  APP: 'app',
  // No marker of ours, but the contract keys are set and the plugin's reports
  // are there too — gtd:init got here first.
  PLUGIN: 'gtd-plugin',
  // Contract keys set by something we don't recognise (a hand-rolled rc).
  EXTERNAL: 'external',
  // Nothing declares any of it.
  NONE: 'none',
});

// A key that only the gtd plugin's snippet writes, used to tell its block apart
// from a hand-rolled rc. Its reports are the plugin's whole reason for existing,
// so this is the most stable signal available. Only reachable for a pre-0.13.0
// plugin install, which wrote no marker; from 0.13.0 the fence below answers first.
const PLUGIN_SIGNAL_KEY = 'report.in.filter';

// The fence `gtd:init` wraps its own append in (init SKILL.md, Step 5). We never
// write it, so a contract block inside it was written by the plugin. Prefixes
// only: the opening line ends in prose the plugin owns and may reword.
const PLUGIN_FENCE_START = '# === GTD Configuration';
const PLUGIN_FENCE_END = '# === end GTD Configuration';

const snippet = readFileSync(SNIPPET_PATH, 'utf8');

/** The contract block, marker-wrapped and ready to append verbatim. */
export const CONTRACT_BLOCK = snippet;

/** The contract's version, read off the block itself. */
export const CONTRACT_VERSION = parseVersion(snippet) ?? 0;

/**
 * Every Taskwarrior configuration key the block sets, in file order — the keys a
 * store must have for the app to behave as designed.
 */
export const CONTRACT_KEYS = Object.freeze(parseKeys(snippet));

/** Each contract key's value as the block spells it — what a store must set it to. */
export const CONTRACT_VALUES = Object.freeze(parseSettings(snippet));

/** The keys the block only defaults: they must be set, but any value satisfies them. */
export const TUNABLE_KEYS = Object.freeze(parseTunableKeys(snippet));

/**
 * UDA values a contract version renamed. Declaring the new value moves no
 * task, so each rename is also a migration `pnpm run setup` runs: every task
 * still at `from` is moved to `to` (TaskService.migrateValueRenames). History,
 * not a second spelling of the contract — append, never edit.
 */
export const VALUE_RENAMES = Object.freeze([
  Object.freeze({ since: 4, uda: 'flowstage', from: 'inbox', to: 'queued' }),
  Object.freeze({ since: 5, uda: 'flowstage', from: 'reviewed', to: 'in-review' }),
]);

/**
 * Read the contract's state out of a store.
 *
 * @param {string} show - `task _show` output: the EFFECTIVE configuration, which
 *   is what actually decides whether a modify errors or an urgency ranks. Reading
 *   the taskrc text alone would miss an `include`d file.
 * @param {string} baseline - `task rc:/dev/null _show` output: the same effective
 *   configuration for a VANILLA store, i.e. Taskwarrior's built-in defaults. A
 *   fresh store already reports a few of our contract keys (the `next` special-tag
 *   boost, the priority coefficients), so telling a store's own config apart from
 *   what Taskwarrior ships needs this. Empty means "no baseline", and then every
 *   set key counts as the store's own (the pre-fix behaviour).
 * @param {string} taskrc - the taskrc's raw text, for the marker and version
 *   (both are comments, so `_show` never reports them).
 */
export function contractStatus({ show = '', baseline = '', taskrc = '' } = {}) {
  const missing = missingKeys(show);
  const mismatched = mismatchedKeys(show);
  return {
    expectedVersion: CONTRACT_VERSION,
    installedVersion: readInstalledVersion(taskrc),
    source: detectSource({ show, baseline, taskrc }),
    satisfied: missing.length === 0 && mismatched.length === 0,
    missing,
    mismatched,
    keys: CONTRACT_KEYS,
  };
}

function missingKeys(show) {
  return CONTRACT_KEYS.filter((key) => !isSet(show, key));
}

// Set, but to something else. A key being present is not enough: a renamed
// UDA value leaves every key declared while Taskwarrior rejects the new value.
function mismatchedKeys(show) {
  const effective = parseSettings(show);
  return CONTRACT_KEYS.filter(
    (key) => !TUNABLE_KEYS.includes(key) && key in effective && effective[key] !== CONTRACT_VALUES[key],
  );
}

// Only our marker carries a version, so an unmarked store is never "older" —
// there is no block to swap, and setup completes it by appending instead.
function isOlderBlock(status) {
  return status.installedVersion !== null && status.installedVersion < CONTRACT_VERSION;
}

/**
 * Does the store carry a block of ours that setup should swap for this one?
 * An older version, or one whose keys were edited away from the contract.
 */
export function isBlockToReplace(status) {
  return isOlderBlock(status) || (status.installedVersion !== null && !status.satisfied);
}

/** What an unsatisfied store lacks, one phrase per kind of gap, for a report. */
export function describeGaps(status) {
  return [
    status.missing.length ? `missing: ${status.missing.join(', ')}` : null,
    status.mismatched.length ? `set to another value: ${status.mismatched.join(', ')}` : null,
  ].filter(Boolean);
}

/** Was the store's block written by a newer build? Then it is that build's to change. */
export function isNewerBlock(status) {
  return status.installedVersion !== null && status.installedVersion > CONTRACT_VERSION;
}

// Only OUR block carries a version. An unmarked store (the plugin's block, or a
// hand-rolled rc) has nothing to read, and `null` says so.
function readInstalledVersion(taskrc) {
  return taskrc.includes(MARKER_START) ? parseVersion(taskrc) : null;
}

/**
 * Does the store's version match ours? `null` when there is nothing to compare —
 * an unmarked block (the plugin's, or a hand-rolled rc) carries no version, so
 * "unknown" is the honest answer rather than "mismatch".
 */
export function versionMatches(status) {
  return status.installedVersion === null ? null : status.installedVersion === CONTRACT_VERSION;
}

function detectSource({ show, baseline, taskrc }) {
  // The marker alone no longer names the writer. From gtd 0.13.0 the plugin's
  // snippet carries it too — deliberately, since that shared marker is what
  // keeps either install order down to one block. What still separates them is
  // WHERE the block sits: gtd:init fences everything it appends, so a
  // plugin-written block is inside that fence and ours never is.
  if (taskrc.includes(MARKER_START)) {
    return contractBlockIsPluginFenced(taskrc) ? SOURCE.PLUGIN : SOURCE.APP;
  }
  if (!declaresContractConfig(show, baseline)) return SOURCE.NONE;
  // No marker at all: a pre-0.13.0 plugin install, or someone's own rc.
  return isSet(show, PLUGIN_SIGNAL_KEY) ? SOURCE.PLUGIN : SOURCE.EXTERNAL;
}

// Is the contract block inside the fence gtd:init wraps its append in? Matched
// on the fence's stable prefix, because its opening line carries trailing prose
// ("— added by gtd:init") that is the plugin's to reword.
function contractBlockIsPluginFenced(taskrc) {
  const fenceStart = taskrc.indexOf(PLUGIN_FENCE_START);
  if (fenceStart === -1) return false;
  const marker = taskrc.indexOf(MARKER_START);
  const fenceEnd = taskrc.indexOf(PLUGIN_FENCE_END, fenceStart);
  // An unterminated fence runs to end-of-file; treat it as open-ended rather
  // than as "not fenced", so a truncated rc doesn't silently read as ours.
  return marker > fenceStart && (fenceEnd === -1 || marker < fenceEnd);
}

// Does the store set any contract key that Taskwarrior does NOT already ship? A
// fresh store is not blank to `_show` — Taskwarrior defaults a few of our keys
// (the `next` boost, the priority coefficients). Diffing against the vanilla
// baseline, rather than a hand-kept list of "which keys Taskwarrior ships", is
// what keeps a first-ever store reading as `none` even when a Taskwarrior version
// changes its defaults. With no baseline, every set key counts (the old rule).
function declaresContractConfig(show, baseline) {
  return CONTRACT_KEYS.some((key) => isSet(show, key) && !isSet(baseline, key));
}

// `_show` prints one `key=value` per line. A contract key is user-defined, so it
// appears only when something set it — absence is the signal.
function isSet(show, key) {
  return new RegExp(`^${key.replace(/\./g, '\\.')}=`, 'm').test(show);
}

/**
 * Cut every marker-delimited block out of a config file's text — the inverse of
 * the append `setup.mjs` does, and the one piece of teardown worth having as a
 * pure function: it is all of the file surgery, and it is testable without a
 * store, a HOME, or the `task` binary.
 *
 * Whole lines only, and the blank line the append put in front of the block goes
 * with it, so removing a block that was appended by setup restores the file
 * byte-for-byte. A start marker with no matching end is left alone and reported
 * — a truncated or hand-edited file is not something to guess at.
 *
 * @param {string} text - the file's contents.
 * @param {{start: string, end: string}} markers - the block's delimiter lines.
 * @returns {{text: string, removed: number, unterminated: boolean}}
 */
export function removeMarkedBlocks(text, { start, end }) {
  let out = text;
  let removed = 0;
  for (;;) {
    const from = out.indexOf(start);
    if (from === -1) return { text: out, removed, unterminated: false };
    const endAt = out.indexOf(end, from);
    if (endAt === -1) return { text: out, removed, unterminated: true };
    const lineStart = out.lastIndexOf('\n', from) + 1;
    const lineEnd = out.indexOf('\n', endAt + end.length);
    const after = lineEnd === -1 ? out.length : lineEnd + 1;
    out = `${out.slice(0, lineStart).replace(/\n{2,}$/, '\n')}${out.slice(after)}`;
    removed += 1;
  }
}

/**
 * Swap the first marker-delimited block for `block` — the in-place upgrade of a
 * store's contract. Whole lines only, and nothing outside the block moves, so
 * the user's own config around it is kept byte-for-byte. A start marker with no
 * matching end is left alone and reported, as in `removeMarkedBlocks`.
 *
 * @param {string} text - the file's contents.
 * @param {{start: string, end: string}} markers - the block's delimiter lines.
 * @param {string} block - the replacement, markers included, newline-terminated.
 * @returns {{text: string, replaced: boolean, unterminated: boolean}}
 */
export function replaceMarkedBlock(text, { start, end }, block) {
  const from = text.indexOf(start);
  if (from === -1) return { text, replaced: false, unterminated: false };
  const endAt = text.indexOf(end, from);
  if (endAt === -1) return { text, replaced: false, unterminated: true };
  const lineStart = text.lastIndexOf('\n', from) + 1;
  const lineEnd = text.indexOf('\n', endAt + end.length);
  const after = lineEnd === -1 ? text.length : lineEnd + 1;
  return { text: `${text.slice(0, lineStart)}${block}${text.slice(after)}`, replaced: true, unterminated: false };
}

/** The contract block's own markers, for `removeMarkedBlocks` and `replaceMarkedBlock`. */
export const CONTRACT_MARKERS = Object.freeze({ start: MARKER_START, end: MARKER_END });

function parseVersion(text) {
  const match = new RegExp(`^${VERSION_KEY}(\\d+)`, 'm').exec(text);
  return match ? Number(match[1]) : null;
}

// Every `key=value` line in the block, comments and blanks skipped.
function parseKeys(text) {
  return Object.keys(parseSettings(text));
}

// `key=value` lines as an object, in file order; the last spelling of a key
// wins, as it does in Taskwarrior. Reads the snippet and `_show` alike.
function parseSettings(text) {
  const settings = {};
  for (const line of text.split('\n')) {
    const match = SETTING_LINE.exec(line.trim());
    if (match) settings[match[1]] = match[2];
  }
  return settings;
}

function parseTunableKeys(text) {
  const lines = text.split('\n').map((line) => line.trim());
  return lines.flatMap((line, i) => {
    if (lines[i - 1] !== TUNABLE_MARK) return [];
    const match = SETTING_LINE.exec(line);
    // The snippet is ours, so a mark with no setting under it is a typo that
    // would silently make the key required again.
    if (!match) throw new Error(`${TUNABLE_MARK} must be followed by a key=value line, found "${line}"`);
    return [match[1]];
  });
}
