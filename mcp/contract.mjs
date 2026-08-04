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
// so this is the most stable signal available.
const PLUGIN_SIGNAL_KEY = 'report.in.filter';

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

/**
 * Read the contract's state out of a store.
 *
 * @param {string} show - `task _show` output: the EFFECTIVE configuration, which
 *   is what actually decides whether a modify errors or an urgency ranks. Reading
 *   the taskrc text alone would miss an `include`d file.
 * @param {string} taskrc - the taskrc's raw text, for the marker and version
 *   (both are comments, so `_show` never reports them).
 */
export function contractStatus({ show = '', taskrc = '' } = {}) {
  const missing = missingKeys(show);
  return {
    expectedVersion: CONTRACT_VERSION,
    installedVersion: readInstalledVersion(taskrc),
    source: detectSource({ show, taskrc, missing }),
    satisfied: missing.length === 0,
    missing,
    keys: CONTRACT_KEYS,
  };
}

function missingKeys(show) {
  return CONTRACT_KEYS.filter((key) => !isSet(show, key));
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

function detectSource({ show, taskrc, missing }) {
  if (taskrc.includes(MARKER_START)) return SOURCE.APP;
  if (missing.length === CONTRACT_KEYS.length) return SOURCE.NONE;
  return isSet(show, PLUGIN_SIGNAL_KEY) ? SOURCE.PLUGIN : SOURCE.EXTERNAL;
}

// `_show` prints one `key=value` per line. A contract key is user-defined, so it
// appears only when something set it — absence is the signal.
function isSet(show, key) {
  return new RegExp(`^${key.replace(/\./g, '\\.')}=`, 'm').test(show);
}

function parseVersion(text) {
  const match = new RegExp(`^${VERSION_KEY}(\\d+)`, 'm').exec(text);
  return match ? Number(match[1]) : null;
}

// Every `key=value` line in the block, comments and blanks skipped.
function parseKeys(text) {
  return text
    .split('\n')
    .map((line) => /^([a-z][\w.]*)=/.exec(line.trim())?.[1])
    .filter(Boolean);
}
