// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// A chain of tasks reads its order off the titles: each step is prefixed
// `[n/N] ` (title.mjs UNIT_RULE asks for exactly that), e.g. `[03/35] SA-3481 …`.
// Creation order is no substitute — steps are added, split and re-cut long
// after the chain was first written down.

const CHAIN_PREFIX = /^\[(\d+)\/(\d+)\]/;

/**
 * The `[n/N]` position a description opens with, as numbers — or null when it
 * carries none. Leading zeros are the writer's padding, not part of the number.
 */
export function chainPosition(description) {
  const match = CHAIN_PREFIX.exec(String(description ?? ''));
  if (!match) return null;
  return { step: Number(match[1]), of: Number(match[2]) };
}

/**
 * Comparator for raw Taskwarrior tasks in chain order: prefixed steps by their
 * number, then every unprefixed task after them. Ties (and the unprefixed tail)
 * fall back to creation (`entry`, which sorts as a string), then uuid, so the
 * order never depends on how the store happened to export them.
 */
export function byChainOrder(a, b) {
  const pa = chainPosition(a.description);
  const pb = chainPosition(b.description);
  if (pa && !pb) return -1;
  if (!pa && pb) return 1;
  if (pa && pb && pa.step !== pb.step) return pa.step - pb.step;
  return String(a.entry ?? '').localeCompare(String(b.entry ?? '')) || a.uuid.localeCompare(b.uuid);
}
