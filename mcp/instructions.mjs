// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The `instructions` string announced at MCP initialize — what a client puts in
// front of the model before any tools/list. It is the one place that says how
// the tools relate: the two use cases sharing the store (GTD, the user's own
// tasks; Flow, coding work dispatched to agents), which step each tool serves,
// and the protocol a dispatched worker follows when it is handed nothing but a
// task uuid — for an outside worker this text is the whole contract. Every fact
// it states that the service enforces (stage order, the bucket a stage files
// into, which stage closes a task, the bulk limit) is derived from the service's
// exports, so the prose cannot drift from the code;
// server-instructions.service-spec pins that every registered tool is named.

import { FLOW_STAGES, FLOW_STAGE_BUCKET, BULK_MODIFY_LIMIT } from './services/TaskService.mjs';

// The stage that completes a flow task, the hand-off stage before it, and the
// dispatch stage before that — positions in the service's own order.
const CLOSING_STAGE = FLOW_STAGES.find((stage) => FLOW_STAGE_BUCKET[stage].completes);
const REVIEW_STAGE = FLOW_STAGES[FLOW_STAGES.indexOf(CLOSING_STAGE) - 1];
const DISPATCH_STAGE = FLOW_STAGES[FLOW_STAGES.indexOf(REVIEW_STAGE) - 1];
const WORKER = FLOW_STAGE_BUCKET[DISPATCH_STAGE].waitingon;

function stageLine(stage) {
  const { bucket, waitingon, completes } = FLOW_STAGE_BUCKET[stage];
  if (completes) return `  - ${stage} → completes the task`;
  return waitingon ? `  - ${stage} → ${bucket} (waitingon: ${waitingon})` : `  - ${stage} → ${bucket}`;
}

export const SERVER_INSTRUCTIONS = [
  '# Task store',
  'These tools wrap one Taskwarrior store through the `task` CLI — the same store the',
  'user\'s own `task` commands, the local web app (dashboard at http://localhost:1024) and',
  'the `task` Claude Code plugin read. A task written by any of them is visible to all.',
  'Prefer these tools for every read and write; address a task by its uuid (full, or a',
  'leading prefix), never by the integer id, which shifts. Read a task\'s annotations',
  'before acting on it: they carry its diagnosis, links and scope updates.',
  'Two use cases share the store: GTD (the user\'s own tasks) and Flow (coding work',
  'dispatched to agents). A task carrying `flowstage` is a flow task: the Flow rules',
  'below override GTD for it.',
  '',
  '# GTD: the user\'s own tasks',
  'A pending task is in exactly one bucket, given by its state tag:',
  '  - in — captured, not yet decided (also any task with no state tag at all)',
  '  - next — actionable now',
  '  - waiting — blocked on someone; `waitingon` names who',
  '  - someday — parked, dateless',
  '  - tick — deferred to a date (`wait`); asleep and off every list until then',
  '  - reference — a project\'s reference card, not work (see below)',
  'Other tags are topics. `project` files a task; `gtdparent` links it to a card.',
  'Tool by tool:',
  '1. Capture: capture_task (bare, +in) or add_task (with project/tags decided); add_tickler',
  '   to capture straight into the tickler for a date.',
  '2. Clarify: list_inbox shows what needs a decision. clarify_task moves an +in task into',
  '   next/waiting/someday/reference (waiting needs `waitingOn`); set_tickler defers an',
  '   existing task to a date; delete_task drops one you will not do.',
  '3. Engage: list_tasks (filter by project/tag/status/gtdparent/search, ranked by urgency),',
  '   list_projects, get_task. start_task marks it active (and pulls a parked task into',
  '   next); stop_task pauses; complete_task closes it; annotate_task / denotate_task',
  '   record what happened. When scope shifts mid-work, annotate rather than rewrite.',
  '   move_task reorders the user\'s manual work order (before/after another task).',
  '4. Review: list_tickler (what is asleep), list_reference (the cards), reopen_task',
  '   brings a completed or dropped task back (optionally into another bucket).',
  'modify_task is the general edit (title, project, tags, dates, UDAs — not flowstage).',
  '',
  '# Reference cards and chains',
  'A `reference` card holds a project\'s links, paths and resume commands in its',
  'annotations. Its action tasks point at it through `gtdparent`; a chain step titles',
  'itself "[n/N] …". list_children reads a card\'s chain in that order with its',
  'done/total progress. Cards are never promoted to work: start/complete on one only',
  'times or closes it.',
  '',
  '# Flow: agent-dispatched coding work',
  'set_flowstage moves a task to a stage AND files it in the bucket that stage implies;',
  'list_flow_stages gives the order:',
  ...FLOW_STAGES.map(stageLine),
  'Move a flow task only with set_flowstage, block_flow_task and unblock_flow_task — never',
  'clarify_task, start_task or bucket tags, which split the stage from its bucket',
  '(modify_task/bulk_modify_tasks refuse flowstage outright). Close one with',
  `set_flowstage ${CLOSING_STAGE}; complete_task on a flow task also merges it, stamping`,
  `${CLOSING_STAGE}. Either clears its bucket and blocker, and on a task already completed`,
  'stamps the stage only. Stage null leaves the flow, clearing the stage and nothing else.',
  'A started task cannot enter a waiting stage until stopped.',
  'Blocked is a marker, not a stage: the task waits on someone other than its stage\'s',
  'own blocker. block_flow_task {uuid, on, note?} sets it without moving the stage;',
  'unblock_flow_task restores the stage\'s bucket and blocker. list_flow_tasks reads the',
  'board: every flow task grouped by stage, each flagged `blocked`.',
  '',
  '# Dispatched-task protocol',
  `Given a task uuid to work, the task sits at ${DISPATCH_STAGE}, waiting on "${WORKER}" — you.`,
  '1. Read: get_task it and every annotation — `ready:` is the scope, `done:` the exit',
  '   criteria, later notes amend both. get_task its `gtdparent` card for repo paths,',
  '   links and resume commands; list_children shows the chain, and earlier steps\'',
  '   `result:` notes describe work already done.',
  '2. Record: annotate_task the task with each decision and scope change. Never rewrite',
  '   its description or change its tags; touch no other task except to capture friction (below).',
  '3. Blocked on a person or decision: block_flow_task {uuid, on, note} and stop. On',
  '   resuming after it clears, unblock_flow_task first.',
  '4. Finished: annotate a `result:` note (what changed, test results, deviations and why,',
  `   the MR URL if one was opened), then set_flowstage ${REVIEW_STAGE} — unless the dispatch`,
  '   says the dispatcher moves the stage.',
  `5. Stop. ${CLOSING_STAGE} is set by the owner once the work lands, never by the worker.`,
  '',
  '# Bulk edits',
  'preview_bulk_modify lists what a filter matches, changing nothing; bulk_modify_tasks',
  `then applies one change to the uuids you pass (at most ${BULK_MODIFY_LIMIT}), each reported`,
  'on its own. Never bulk-apply from a filter you have not previewed, and never delete',
  'from a search result — text search matches annotations, so confirm each uuid first.',
  '',
  '# Store health',
  'store_contract reports whether the store carries the .taskrc contract these tools',
  'depend on (the UDAs and urgency coefficients). Check it when a write fails on an',
  'unknown attribute or a ranked listing ignores the buckets; the fix is `pnpm run setup`.',
  '',
  '# Friction',
  'If an operation these tools cannot do forces a fallback to the `task` CLI, capture that',
  'gap in the same session as a task under `project:tasks-app`, describing the operation.',
].join('\n');
