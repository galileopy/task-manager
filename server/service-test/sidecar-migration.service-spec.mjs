// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The one-time JSON -> SQLite import. Our GTD state used to be a JSON document
// (first inside the Taskwarrior data dir at ~/.task/gtd-sidecar.json, later in
// our own app data dir). It now lives in a SQLite DB beside the historic JSON
// path. An existing install must not lose its contexts/settings/event log when
// the backing store changes, so on first open the Sidecar seeds the DB from a
// JSON source — the new-home file first, then the legacy location — exactly once.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Sidecar } from '../gtd/sidecar.mjs';

const LEGACY = {
  settings: { defaultContext: '@migrated', inboxAgeThresholdDays: 3 },
  contexts: [{ id: 'c1', label: '@home', sortOrder: 1, archivedAt: null }],
  projects: { alpha: { name: 'alpha', outcome: 'shipped', status: 'active', reviewCadenceDays: 7, lastReviewedAt: null } },
  events: [{ id: 'e1', taskId: 't1', projectId: null, type: 'seeded', payload: { note: 'hi' }, at: '2026-08-01T00:00:00.000Z' }],
};

describe('sidecar JSON -> SQLite import', () => {
  let dir;
  before(async () => { dir = await mkdtemp(join(tmpdir(), 'sidecar-mig-')); });
  after(() => rm(dir, { recursive: true, force: true }));

  let n = 0;
  const paths = () => {
    const base = join(dir, `run-${n++}`);
    return { newPath: join(base, 'new', 'gtd-sidecar.json'), legacyPath: join(base, 'old', 'gtd-sidecar.json') };
  };
  const dbFor = (jsonPath) => jsonPath.replace(/\.json$/, '.db');
  const seed = async (path, data = LEGACY) => {
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, JSON.stringify(data), 'utf8');
  };

  it('imports from the new-home JSON when present (legacy ignored)', async () => {
    const { newPath, legacyPath } = paths();
    await seed(newPath, { ...LEGACY, contexts: [{ id: 'new', label: '@office', sortOrder: 1, archivedAt: null }] });
    await seed(legacyPath);

    const sidecar = new Sidecar(newPath, { legacyPath });
    const contexts = await sidecar.getContexts();
    assert.deepEqual(contexts.map((c) => c.label), ['@office']);
    sidecar.close();
  });

  it('falls back to the legacy JSON and imports its contents', async () => {
    const { newPath, legacyPath } = paths();
    await seed(legacyPath);

    const sidecar = new Sidecar(newPath, { legacyPath });
    assert.equal((await sidecar.getSettings()).defaultContext, '@migrated');
    assert.equal((await sidecar.getSettings()).inboxAgeThresholdDays, 3);
    assert.deepEqual((await sidecar.getContexts()).map((c) => c.label), ['@home']);
    assert.deepEqual(Object.keys(await sidecar.getProjects()), ['alpha']);

    const events = await sidecar.getEvents();
    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'seeded');
    assert.deepEqual(events[0].payload, { note: 'hi' });

    // the DB now exists at the derived path
    assert.ok(existsSync(dbFor(newPath)), 'SQLite db written beside the sidecar path');
    sidecar.close();
  });

  it('imports once — a later open does not re-seed even if the JSON is still there', async () => {
    const { newPath, legacyPath } = paths();
    await seed(legacyPath);

    const first = new Sidecar(newPath, { legacyPath });
    await first.appendEvent({ taskId: 't2', type: 'created' });
    assert.equal((await first.getEvents()).length, 2); // seeded + created
    first.close();

    // A fresh instance on the same DB with the legacy source still present must
    // not import a second time (would duplicate the 'seeded' event).
    const second = new Sidecar(newPath, { legacyPath });
    assert.equal((await second.getEvents()).length, 2);
    second.close();
  });

  it('starts empty when neither source exists', async () => {
    const { newPath, legacyPath } = paths();
    const sidecar = new Sidecar(newPath, { legacyPath });
    assert.deepEqual(await sidecar.getContexts(), []);
    assert.equal((await sidecar.getSettings()).inboxAgeThresholdDays, 7); // default
    assert.deepEqual(await sidecar.getEvents(), []);
    sidecar.close();
  });

  it('a write racing the first open lands on top of the imported data', async () => {
    const { newPath, legacyPath } = paths();
    await seed(legacyPath);

    const sidecar = new Sidecar(newPath, { legacyPath });
    // Both await the single memoized open; the append runs after the import.
    await Promise.all([
      sidecar.getContexts(),
      sidecar.appendEvent({ taskId: 't3', type: 'created' }),
    ]);

    const events = await sidecar.getEvents();
    assert.deepEqual(events.map((e) => e.type).sort(), ['created', 'seeded'], 'imported event survived the concurrent write');
    sidecar.close();
  });
});
