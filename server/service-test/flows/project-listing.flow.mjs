// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { addTask } from './archive-project.flow.mjs';

export async function seedBucketedProjectWork(mcp) {
  await addTask(mcp, { description: 'act', project: 'alpha', tags: ['next'] });
  await addTask(mcp, { description: 'park', project: 'alpha', tags: ['someday'] });
  await addTask(mcp, { description: 'park more', project: 'alpha', tags: ['someday'] });
  await addTask(mcp, { description: 'card', project: 'alpha', tags: ['reference'] });
  await addTask(mcp, { description: 'asleep', project: 'alpha', tags: ['tick'], due: '2099-01-01' });
  await addTask(mcp, { description: 'sub work', project: 'alpha.sub', tags: ['next'] });
}

export async function seedProject({ api }, fields) {
  const created = await api.createProject(fields);
  if (created.status !== 201) throw new Error(`POST /api/v1/projects did not create ${fields.name}`);
  return created.body;
}

export async function seedArchivedMetaProject(ctx, fields) {
  await seedProject(ctx, fields);
  const archived = await ctx.api.archiveProject(fields.name);
  if (archived.status !== 200) throw new Error(`POST /api/v1/projects/${fields.name}/archive did not archive it`);
}

export async function seedPrefixedProjects({ mcp }) {
  await addTask(mcp, { description: 'own work', project: 'api', tags: ['next'] });
  await addTask(mcp, { description: 'sub work', project: 'api.sub', tags: ['someday'] });
  await addTask(mcp, { description: 'neighbour work', project: 'api-utilities', tags: ['next'] });
}

export async function seedReviewedProject(ctx, name) {
  await seedProject(ctx, { name });
  const reviewed = await ctx.api.patchProject(name, { markReviewedNow: true });
  if (!reviewed.body?.lastReviewedAt) throw new Error(`PATCH /api/v1/projects did not mark ${name} reviewed`);
}
