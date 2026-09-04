// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Shared assertion for the decorated row contract Catalog.taskDecoder
// requires on every row. Used by every spec that asserts on a decorated view
// model (view-models, review-view-model) so the contract is pinned once.

import assert from 'node:assert/strict';

export function assertDecoratedRow(row) {
  for (const key of [
    'cardClass',
    'desc',
    'metaBits',
    'uuid',
    'shortUuid',
    'isActive',
    'pills',
    'notes',
    'annotations',
    'project',
    'tags',
    'waitingOn',
    'urgency',
    'dueISO',
    'doneISO',
    'searchText',
  ]) {
    assert.equal(key in row, true, `decorated row is missing "${key}"`);
  }
}
