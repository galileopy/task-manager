// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Shared assertion for the decorated row contract Catalog.taskDecoder
// requires on every row. Used by every spec that asserts on a decorated view
// model (view-models, review-view-model) so the contract is pinned once.

import assert from 'node:assert/strict';

// The contract's default stages, which the test store keeps. Spelled here rather
// than imported: the oracle must not be the constant under test.
export const FLOW_STAGE_ORDER = ['queued', 'refined', 'dispatched', 'self-review', 'in-review', 'merged'];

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
    'flowStage',
    'flowStages',
  ]) {
    assert.equal(key in row, true, `decorated row is missing "${key}"`);
  }
  // Catalog renders the flow breadcrumb from the row alone, so every row must
  // carry the whole ordered list, not only the rows that have a stage.
  assert.deepEqual(row.flowStages, FLOW_STAGE_ORDER);
}
