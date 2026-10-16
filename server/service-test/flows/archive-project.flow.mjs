// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Arrangement for the archive-project specs. Each helper throws if a step did
// not take, so a spec never archives work that was not there.
import { RecurringSeriesReader } from '../recurring-series.reader.mjs';

// One open task per bucket an archive must keep: someday, a +next task in a
// subproject, the inbox, and the tickler.
export async function seedProjectWork({ mcp }, project) {
  const someday = await addTask(mcp, { description: 'parked idea', project, tags: ['someday'] });
  const next = await addTask(mcp, { description: 'sub action', project: `${project}.sub`, tags: ['next', 'topic'] });
  const inbox = await mcp.capture('unclarified');
  const filed = await mcp.modifyTask({ uuid: inbox.uuid, project });
  if (filed?.project !== project) throw new Error(`modify_task did not file the inbox task under ${project}`);
  const ticklered = await addTask(mcp, { description: 'asleep', project, tags: ['someday'] });
  const asleep = await mcp.setTickler(ticklered.uuid, '2099-01-01');
  if (!asleep?.wait) throw new Error('set_tickler did not defer the tickler task');
  return { someday, next, inbox, ticklered };
}

export async function addTask(mcp, fields) {
  const task = await mcp.addTask(fields);
  if (!task?.uuid) throw new Error(`add_task did not create ${fields.description}`);
  return task;
}

// The store has no API for a recurring series, so it is added on the CLI.
export async function seedSeries({ seed }, project, extra = []) {
  await seed(['add', `project:${project}`, 'recur:P1D', 'due:today', ...extra, '--', 'daily chore']);
  return requireTemplate(seed);
}

// The store as archiveProject leaves a daily series it stopped nine days
// ago — the clock cannot be moved, so the archive is written in the past.
// Nothing was generated since, so resuming it is the catch-up a long archive
// causes.
export async function seedSeriesArchivedDaysAgo({ seed }, project) {
  await seed([
    'rc.recurrence=off', 'add', `project:${project}`, 'recur:P1D', 'due:today-10days', 'until:today-9days',
    '+archived', '--', 'daily chore',
  ]);
  return requireTemplate(seed);
}

async function requireTemplate(seed) {
  const [template] = await new RecurringSeriesReader(seed).loadTemplates();
  if (!template) throw new Error('the recurring series was not created');
  return template;
}

export async function seedArchivedProject({ mcp }, project) {
  await addTask(mcp, { description: 'old work', project, tags: ['someday'] });
  const archived = await mcp.archiveProject({ project });
  if (archived?.tasks !== 1) throw new Error(`archive_project did not archive ${project}`);
}
