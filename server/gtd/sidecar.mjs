import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

// JSON state Taskwarrior can't model: managed contexts, settings thresholds,
// project metadata (outcome/status/review cadence), and an append-only event
// log. Persisted atomically (temp-write + rename) under an in-process async
// lock so concurrent /api/v1 writes can't interleave a torn read-modify-write.

const DEFAULT_SETTINGS = {
  defaultContext: null,
  inboxAgeThresholdDays: 7,
  waitingAgeThresholdDays: 14,
  somedayAgeThresholdDays: 30,
};

function emptyStore() {
  return {
    settings: { ...DEFAULT_SETTINGS },
    contexts: [],
    projects: {},
    events: [],
  };
}

export class Sidecar {
  #path;
  #legacyPath;
  #cache = null;
  #loading = null;
  #queue = Promise.resolve();
  #seq = 0;

  // `legacyPath` is where the sidecar used to live (inside the Taskwarrior data
  // dir, before our state moved to its own app data dir). When set and the new
  // path is absent, the first load adopts the legacy file and rewrites it here —
  // a one-time migration that keeps an existing install's contexts/settings/
  // event log. Left non-destructively in place; cleanup is a separate step.
  constructor(path, { legacyPath = null } = {}) {
    this.#path = path;
    this.#legacyPath = legacyPath;
  }

  #load() {
    if (this.#cache) return Promise.resolve(this.#cache);
    // Memoize the first load so concurrent read()/mutate() callers share ONE
    // migration — otherwise two initial loads could each rewrite the legacy
    // file, or race a mutate's persist and clobber it.
    return (this.#loading ??= this.#initialLoad());
  }

  async #initialLoad() {
    const fromNew = await this.#readParsed(this.#path);
    if (fromNew) return (this.#cache = fromNew);

    const fromLegacy = this.#legacyPath && (await this.#readParsed(this.#legacyPath));
    if (fromLegacy) {
      await this.#persist(fromLegacy); // rewrite to the new home, once
      return this.#cache;
    }
    return (this.#cache = emptyStore());
  }

  // Parse the store at `path`, or null if it isn't there. Absence is a normal
  // answer (first run / not-yet-migrated), not an error.
  async #readParsed(path) {
    try {
      return { ...emptyStore(), ...JSON.parse(await readFile(path, 'utf8')) };
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
  }

  // Serialize all mutations through a single promise chain (the JS event loop
  // is single-threaded, but awaits inside a read-modify-write still interleave
  // without this).
  #withLock(fn) {
    const run = this.#queue.then(() => fn());
    // Keep the chain alive even if a mutation rejects.
    this.#queue = run.then(() => {}, () => {});
    return run;
  }

  async #persist(store) {
    await mkdir(dirname(this.#path), { recursive: true });
    const tmp = `${this.#path}.${process.pid}.${++this.#seq}.tmp`;
    await writeFile(tmp, JSON.stringify(store, null, 2), 'utf8');
    await rename(tmp, this.#path);
    this.#cache = store;
  }

  // Read-only snapshot (deep-cloned so callers can't mutate the cache).
  async read() {
    const store = await this.#load();
    return structuredClone(store);
  }

  // Mutate under lock. `fn(store)` mutates the store in place; its return value
  // is passed back to the caller after the store is persisted.
  async mutate(fn) {
    return this.#withLock(async () => {
      const store = await this.#load();
      const result = await fn(store);
      await this.#persist(store);
      return result;
    });
  }
}

export { DEFAULT_SETTINGS };
