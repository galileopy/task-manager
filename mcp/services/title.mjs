// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The description is the task's TITLE. Everything else a task carries — the
// diagnosis, links, scope changes, why it matters — belongs in annotations,
// where it stays out of every list and can be added, removed and dated one
// note at a time. The limit is soft: a long title is written as asked, and the
// write answers with a warning, because refusing would lose a capture the user
// just made. Both transports read the rule and the check from here.

export const TITLE_SOFT_LIMIT = 90;

export const TITLE_RULE =
  `The description is the task's TITLE — one short line naming the outcome, ideally under ${TITLE_SOFT_LIMIT} characters. `
  + 'Context (diagnosis, links, why, scope notes) does NOT go here: add it afterwards with annotate_task. '
  + `A description over ${TITLE_SOFT_LIMIT} characters is still written, and the response carries a "warnings" entry asking for a shorter title plus an annotation.`;

export const UNIT_RULE =
  'One task is ONE independent unit of work — something a single sitting can finish and mark done. '
  + 'When a request holds several items or steps, create one task per item, give them all a shared grouping tag, '
  + 'and prefix each title with its step as "[n/m] " (e.g. "[2/3] Wire the REST route") so the order reads off the list.';

/** @returns {string[]} zero or one warnings for the given description */
export function titleWarnings(description) {
  const length = (description ?? '').trim().length;
  if (length <= TITLE_SOFT_LIMIT) return [];
  return [
    `description is ${length} characters, over the ${TITLE_SOFT_LIMIT}-character title limit — `
    + 'shorten it to a title and move the rest into an annotation (annotate_task / POST /tasks/:id/annotate).',
  ];
}

/** Attach `warnings` to a payload only when there is something to say. */
export function withTitleWarnings(payload, description) {
  if (description === undefined || !payload || typeof payload !== 'object') return payload;
  const warnings = titleWarnings(description);
  return warnings.length ? { ...payload, warnings } : payload;
}
