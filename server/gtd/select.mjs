// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Selection rules over task RECORDS (the `toTaskRecord` shape) — which tasks
// belong on Ready / Today / a project page, and the capacity filters that
// narrow them.
//
// These live apart from the routes because two surfaces read them: the record
// endpoints in api.mjs (`/api/v1/tasks/ready`, `/tasks/today`, `/projects/:id`,
// `/reviews/weekly`) and the decorated view models in server.mjs
// (`/api/v1/today`, `/api/v1/ready`, `/api/v1/project/:id`, `/review/weekly`).
// A view model that re-spelled a filter would drift from the record endpoint it
// is supposed to mirror, so neither file owns a copy.

import { STATUS } from '../../shared/vocab.js';
import { isDeferredFuture, withAgeDays } from './serialize.mjs';
import { PROJECT_STATUS_ACTIVE, DEFAULT_REVIEW_CADENCE_DAYS } from './sidecar.mjs';

// Energy is ordinal, so a cap compares ranks rather than strings.
const ENERGY_RANK = { low: 1, medium: 2, high: 3 };

const MS_PER_DAY = 86400000;

// Statuses that can never be overdue: an unclarified capture has made no
// commitment yet, and a reference card holds no work to be late on.
const NEVER_OVERDUE = new Set([STATUS.INBOX, STATUS.REFERENCE]);

/** The records a review looks at: everything not still asleep in the tickler. */
export function awakeRecords(records, nowMs) {
  return records.filter((t) => !isDeferredFuture(t, nowMs));
}

/**
 * The weekly review's aging set for one bucket: awake records that have sat in
 * `status` for at least `thresholdDays`. Each carries `ageDays`.
 */
export function agingOf(awake, status, thresholdDays, nowMs) {
  return awake
    .filter((t) => t.status === status)
    .map((t) => withAgeDays(t, nowMs))
    .filter((t) => t.ageDays >= thresholdDays);
}

/**
 * Whether an active project is past its review cadence. A project that has
 * never been reviewed is overdue by definition; one with no cadence never is.
 */
export function isOverdueForReview(project, nowMs) {
  if (project.status !== PROJECT_STATUS_ACTIVE || !project.reviewCadenceDays) return false;
  if (!project.lastReviewedAt) return true;
  return new Date(project.lastReviewedAt).getTime() + project.reviewCadenceDays * MS_PER_DAY < nowMs;
}

/**
 * Cap a record list by time estimate and energy. A task with no estimate is
 * excluded when `max_minutes` is set (it can't be shown to fit); a task with no
 * energy always passes.
 */
export function applyCapacityFilters(items, q) {
  if (q.max_minutes) {
    const cap = Number(q.max_minutes);
    items = items.filter((t) => t.timeEstimateMinutes != null && t.timeEstimateMinutes <= cap);
  }
  if (q.max_energy) {
    const cap = ENERGY_RANK[q.max_energy];
    if (cap) items = items.filter((t) => !t.energy || ENERGY_RANK[t.energy] <= cap);
  }
  return items;
}

/** The actionable set: awake `next` tasks, optionally scoped to one context. */
export function readyTasks(records, nowMs, context) {
  return records.filter(
    (t) =>
      t.status === STATUS.NEXT &&
      !isDeferredFuture(t, nowMs) &&
      (!context || t.context === context),
  );
}

/** Awake, clarified work whose due date has passed. Carries `ageDays`. */
export function overdueTasks(records, nowMs) {
  return records
    .filter(
      (t) =>
        !NEVER_OVERDUE.has(t.status) &&
        !isDeferredFuture(t, nowMs) &&
        t.dueAt &&
        new Date(t.dueAt).getTime() < nowMs,
    )
    .map((t) => withAgeDays(t, nowMs));
}

/** How many awake tasks are still unclarified. */
export function inboxCount(records, nowMs) {
  return records.filter((t) => t.status === STATUS.INBOX && !isDeferredFuture(t, nowMs)).length;
}

/**
 * One project's view: sidecar metadata merged with its awake tasks, plus the
 * derived `stuck` bit and `nextAction`.
 */
export function buildProject(slug, projects, records, nowMs) {
  const meta = projects[slug] || {};
  const projectTasks = records.filter((t) => t.projectId === slug && !isDeferredFuture(t, nowMs));
  const next = projectTasks.find((t) => t.status === STATUS.NEXT) || null;
  const status = meta.status || PROJECT_STATUS_ACTIVE;
  return {
    id: slug,
    name: meta.name || slug,
    outcome: meta.outcome ?? null,
    status,
    reviewCadenceDays: meta.reviewCadenceDays ?? DEFAULT_REVIEW_CADENCE_DAYS,
    lastReviewedAt: meta.lastReviewedAt ?? null,
    stuck: status === PROJECT_STATUS_ACTIVE && !next,
    nextAction: next ? { id: next.id, title: next.title } : null,
    tasks: projectTasks,
  };
}

/**
 * Every project slug known to either the sidecar or the task store, sorted. A
 * project in `archived` (TaskService.projects({ archived })) is left out unless
 * live work has come back into it: its sidecar row outlives the archive, and
 * would otherwise list it as a stuck project with no tasks.
 */
export function allProjectSlugs(projects, records, archived = []) {
  const hidden = new Set(archived);
  const slugs = new Set(Object.keys(projects).filter((slug) => !hidden.has(slug)));
  for (const t of records) if (t.projectId) slugs.add(t.projectId);
  return [...slugs].sort((a, b) => a.localeCompare(b));
}
