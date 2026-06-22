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
  #cache = null;
  #queue = Promise.resolve();
  #seq = 0;

  constructor(path) {
    this.#path = path;
  }

  async #load() {
    if (this.#cache) return this.#cache;
    try {
      const raw = await readFile(this.#path, 'utf8');
      const parsed = JSON.parse(raw);
      this.#cache = { ...emptyStore(), ...parsed };
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      this.#cache = emptyStore();
    }
    return this.#cache;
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
