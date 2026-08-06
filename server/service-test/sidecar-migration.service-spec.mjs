// The one-time sidecar migration. Our JSON state used to live inside the
// Taskwarrior data dir (~/.task/gtd-sidecar.json); it now lives in our own app
// data dir. An existing install must not lose its contexts/settings/event log
// when the path moves, so the Sidecar reads the new location and, if absent,
// falls back once to the legacy location and rewrites it to the new home.
//
// Covered at two levels: the Sidecar mechanism directly, and through the live
// app's REST surface (the only transport that reads sidecar state).

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Sidecar } from '../gtd/sidecar.mjs';

const LEGACY = {
  settings: { defaultContext: '@migrated', inboxAgeThresholdDays: 3 },
  contexts: [{ id: 'c1', name: '@home' }],
  projects: { alpha: { outcome: 'shipped' } },
  events: [{ type: 'seeded' }],
};

describe('sidecar migration from the legacy location', () => {
  let dir;
  before(async () => { dir = await mkdtemp(join(tmpdir(), 'sidecar-mig-')); });
  after(() => rm(dir, { recursive: true, force: true }));

  let n = 0;
  const paths = () => {
    const base = join(dir, `run-${n++}`);
    return { newPath: join(base, 'new', 'gtd-sidecar.json'), legacyPath: join(base, 'old', 'gtd-sidecar.json') };
  };
  const seedLegacy = async (legacyPath, data = LEGACY) => {
    await mkdir(join(legacyPath, '..'), { recursive: true });
    await writeFile(legacyPath, JSON.stringify(data), 'utf8');
  };

  it('reads the new path directly when it already exists (legacy ignored)', async () => {
    const { newPath, legacyPath } = paths();
    await mkdir(join(newPath, '..'), { recursive: true });
    await writeFile(newPath, JSON.stringify({ ...LEGACY, contexts: [{ id: 'new', name: '@office' }] }), 'utf8');
    await seedLegacy(legacyPath);

    const store = await new Sidecar(newPath, { legacyPath }).read();
    assert.deepEqual(store.contexts, [{ id: 'new', name: '@office' }]);
  });

  it('falls back to the legacy file and rewrites it to the new home', async () => {
    const { newPath, legacyPath } = paths();
    await seedLegacy(legacyPath);

    const sidecar = new Sidecar(newPath, { legacyPath });
    const store = await sidecar.read();

    // content adopted from legacy (merged onto the empty-store defaults)
    assert.equal(store.settings.defaultContext, '@migrated');
    assert.equal(store.settings.inboxAgeThresholdDays, 3);
    assert.deepEqual(store.contexts, [{ id: 'c1', name: '@home' }]);
    assert.deepEqual(store.events, [{ type: 'seeded' }]);

    // rewritten to the new home on disk...
    assert.ok(existsSync(newPath), 'new sidecar file was written');
    assert.deepEqual(JSON.parse(await readFile(newPath, 'utf8')).contexts, [{ id: 'c1', name: '@home' }]);
    // ...and the legacy file is left in place (non-destructive; cleanup is separate)
    assert.ok(existsSync(legacyPath), 'legacy file left intact');
  });

  it('migrates once — a later instance with no legacy reads the new home', async () => {
    const { newPath, legacyPath } = paths();
    await seedLegacy(legacyPath);
    await new Sidecar(newPath, { legacyPath }).read();

    const store = await new Sidecar(newPath).read();
    assert.deepEqual(store.contexts, [{ id: 'c1', name: '@home' }]);
  });

  it('starts empty when neither the new nor the legacy file exists', async () => {
    const { newPath, legacyPath } = paths();
    const store = await new Sidecar(newPath, { legacyPath }).read();
    assert.deepEqual(store.contexts, []);
    assert.equal(store.settings.inboxAgeThresholdDays, 7); // default
    assert.equal(existsSync(newPath), false, 'no file written when there is nothing to migrate');
  });

  it('a mutate right after fallback persists on top of the migrated data, not the empty store', async () => {
    const { newPath, legacyPath } = paths();
    await seedLegacy(legacyPath);

    const sidecar = new Sidecar(newPath, { legacyPath });
    // race the first read (which triggers the migration) with a mutation
    const [, ] = await Promise.all([
      sidecar.read(),
      sidecar.mutate((s) => { s.contexts.push({ id: 'c2', name: '@errands' }); }),
    ]);

    const onDisk = JSON.parse(await readFile(newPath, 'utf8'));
    const names = onDisk.contexts.map((c) => c.name).sort();
    assert.deepEqual(names, ['@errands', '@home'], 'migrated context survived the concurrent mutate');
  });
});
