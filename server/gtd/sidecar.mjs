// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
import { readFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

// GTD state Taskwarrior can't model: managed contexts, settings thresholds,
// project metadata (outcome/status/review cadence), and an append-only event
// log. Backed by SQLite (node:sqlite — built into Node >= 22, no dependency).
//
// It used to be one JSON document rewritten whole on every write (temp-write +
// rename under an async lock). The event log is why that stopped scaling: every
// dashboard action appends an event, so each append re-serialized the entire
// growing array — O(n) and a tearing risk. SQLite makes an append one indexed
// INSERT and a lookup an indexed query, and gives atomicity through
// transactions rather than a whole-file rename. The other tables (contexts,
// settings, projects) are tiny; they moved along so there is one store, not two.
//
// The API is typed ops (appendEvent / getEvents / getSettings / setSettings /
// contexts + projects CRUD), not read()/mutate(store => ...): each op is a
// single synchronous burst of DatabaseSync calls after the one awaited open, so
// no read-modify-write can interleave and no external lock is needed.

const DEFAULT_SETTINGS = {
  defaultContext: null,
  inboxAgeThresholdDays: 7,
  waitingAgeThresholdDays: 14,
  somedayAgeThresholdDays: 30,
};
const SETTINGS_KEYS = Object.keys(DEFAULT_SETTINGS);

// Project-metadata defaults — an invariant of the project model, so they live
// with the store that owns it and the API imports them (buildProject etc.).
const PROJECT_STATUS_ACTIVE = 'active';
const PROJECT_STATUSES = [PROJECT_STATUS_ACTIVE, 'on_hold', 'completed', 'dropped'];
const DEFAULT_REVIEW_CADENCE_DAYS = 7;

// Domain errors the REST layer maps to 409 / 404. The store throws these; it
// does not know HTTP status codes (see server/gtd/api.mjs for the mapping).
const ERR_CONTEXT_EXISTS = 'CONTEXT_EXISTS';
const ERR_CONTEXT_NOT_FOUND = 'CONTEXT_NOT_FOUND';
const domainError = (code, message) => Object.assign(new Error(message), { code });

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS contexts (
    id TEXT PRIMARY KEY, label TEXT NOT NULL, sort_order INTEGER NOT NULL, archived_at TEXT
  );
  CREATE TABLE IF NOT EXISTS projects (
    slug TEXT PRIMARY KEY, name TEXT, outcome TEXT, status TEXT,
    review_cadence_days INTEGER, last_reviewed_at TEXT, archived_at TEXT
  );
  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY, task_id TEXT, project_id TEXT, type TEXT NOT NULL,
    payload TEXT, at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS events_task ON events(task_id);
  CREATE INDEX IF NOT EXISTS events_project ON events(project_id);
  CREATE INDEX IF NOT EXISTS events_at ON events(at);
`;

// A .db lives beside where the JSON sidecar did. Callers still pass the historic
// sidecar path (config's sidecarPath); the DB is its sibling, and the JSON file
// itself becomes an import source (see #importOnce).
export function deriveDbPath(p) {
  if (p.endsWith('.db')) return p;
  if (p.endsWith('.json')) return `${p.slice(0, -'.json'.length)}.db`;
  return `${p}.db`;
}

const rowToEvent = (r) => ({
  id: r.id,
  taskId: r.task_id,
  projectId: r.project_id,
  type: r.type,
  payload: r.payload ? JSON.parse(r.payload) : {},
  at: r.at,
});
const rowToContext = (r) => ({ id: r.id, label: r.label, sortOrder: r.sort_order, archivedAt: r.archived_at });
const rowToProject = (r) => ({
  name: r.name,
  outcome: r.outcome,
  status: r.status,
  reviewCadenceDays: r.review_cadence_days,
  lastReviewedAt: r.last_reviewed_at,
  archivedAt: r.archived_at,
});

// `CREATE TABLE IF NOT EXISTS` leaves a table from an older build as it was, so
// a column added since is added here.
const ADDED_COLUMNS = [['projects', 'archived_at', 'TEXT']];

function addMissingColumns(db) {
  for (const [table, column, type] of ADDED_COLUMNS) {
    const present = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
    if (!present) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

// Compared by prefix rather than LIKE, since a slug may hold the LIKE wildcard `_`.
const SUBPROJECT_WHERE = 'substr(slug, 1, ?) = ?';
const buildSubprojectArgs = (slug) => [slug.length + 1, `${slug}.`];
const PROJECT_TREE_WHERE = `slug = ? OR ${SUBPROJECT_WHERE}`;
const buildProjectTreeArgs = (slug) => [slug, ...buildSubprojectArgs(slug)];

export class Sidecar {
  #dbPath;
  #importCandidates;
  #db = null;
  #ready = null;

  // `legacyPath` is the pre-split JSON location (inside the Taskwarrior data
  // dir). Along with the historic same-home JSON, it seeds the DB on first open
  // — a one-time JSON -> SQLite import, tried new-home-first then legacy. Pass
  // `importFrom` to override the candidate list (tests point it at a fixture).
  constructor(sidecarPath, { legacyPath = null, importFrom = null } = {}) {
    this.#dbPath = deriveDbPath(sidecarPath);
    // The DB path is never its own import source — when a caller passes the .db
    // path directly it would otherwise be read as JSON (binary -> parse error).
    this.#importCandidates = (importFrom ?? [sidecarPath, legacyPath]).filter((p) => p && p !== this.#dbPath);
  }

  // Open + schema + one-time import, memoized so concurrent first callers share
  // ONE open and ONE import.
  #open() {
    return (this.#ready ??= this.#init());
  }

  async #init() {
    await mkdir(dirname(this.#dbPath), { recursive: true });
    const db = new DatabaseSync(this.#dbPath);
    db.exec(SCHEMA);
    addMissingColumns(db);
    this.#db = db;
    await this.#importOnce();
    return db;
  }

  // Seed the DB from a legacy JSON store exactly once. The marker is persisted
  // (meta.import_done), set inside the same transaction as the import, so a
  // crash mid-import rolls back and retries, and a user who later clears state
  // is never re-seeded from the stale JSON.
  async #importOnce() {
    if (this.#db.prepare("SELECT 1 FROM meta WHERE key = 'import_done'").get()) return;
    let source = '';
    let parsed = null;
    for (const path of this.#importCandidates) {
      const data = await readJsonStore(path);
      if (data) { source = path; parsed = data; break; }
    }
    this.#tx(() => {
      if (parsed) this.#importParsed(parsed);
      this.#db.prepare('INSERT INTO meta(key, value) VALUES (?, ?)').run('import_done', source);
    });
  }

  #importParsed(store) {
    for (const key of SETTINGS_KEYS) {
      if (store.settings && store.settings[key] !== undefined) this.#setSetting(key, store.settings[key]);
    }
    for (const [i, c] of (store.contexts ?? []).entries()) {
      this.#db
        .prepare('INSERT OR IGNORE INTO contexts(id, label, sort_order, archived_at) VALUES (?, ?, ?, ?)')
        .run(c.id ?? randomUUID(), c.label ?? c.name ?? '', c.sortOrder ?? i + 1, c.archivedAt ?? null);
    }
    for (const [slug, m] of Object.entries(store.projects ?? {})) {
      this.#db
        .prepare('INSERT OR IGNORE INTO projects(slug, name, outcome, status, review_cadence_days, last_reviewed_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(
          slug,
          m.name ?? slug,
          m.outcome ?? null,
          m.status ?? PROJECT_STATUS_ACTIVE,
          m.reviewCadenceDays ?? DEFAULT_REVIEW_CADENCE_DAYS,
          m.lastReviewedAt ?? null,
        );
    }
    for (const e of store.events ?? []) {
      this.#insertEvent({
        id: e.id,
        taskId: e.taskId ?? null,
        projectId: e.projectId ?? null,
        type: e.type ?? 'unknown',
        payload: e.payload ?? {},
        at: e.at,
      });
    }
  }

  // Wrap a synchronous burst of statements so a mid-op throw leaves nothing
  // half-written. Not nested — no method that runs inside #tx opens another.
  #tx(fn) {
    this.#db.exec('BEGIN');
    try {
      const result = fn();
      this.#db.exec('COMMIT');
      return result;
    } catch (err) {
      this.#db.exec('ROLLBACK');
      throw err;
    }
  }

  #insertEvent({ id, taskId = null, projectId = null, type, payload = {}, at }) {
    this.#db
      .prepare('INSERT INTO events(id, task_id, project_id, type, payload, at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id ?? randomUUID(), taskId, projectId, type, JSON.stringify(payload ?? {}), at ?? new Date().toISOString());
  }

  #setSetting(key, value) {
    this.#db
      .prepare('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, JSON.stringify(value));
  }

  #readSettings() {
    const out = { ...DEFAULT_SETTINGS };
    for (const r of this.#db.prepare('SELECT key, value FROM settings').all()) {
      if (r.key in DEFAULT_SETTINGS) out[r.key] = JSON.parse(r.value);
    }
    return out;
  }

  // --- events -------------------------------------------------------------
  async appendEvent({ taskId = null, projectId = null, type, payload = {} }) {
    await this.#open();
    const event = { id: randomUUID(), taskId, projectId, type, payload, at: new Date().toISOString() };
    this.#insertEvent(event);
    return event;
  }

  async getEvents({ taskId = null, projectId = null } = {}) {
    await this.#open();
    const where = [];
    const params = [];
    if (taskId) { where.push('task_id = ?'); params.push(taskId); }
    if (projectId) { where.push('project_id = ?'); params.push(projectId); }
    const clause = where.length ? ` WHERE ${where.join(' AND ')}` : '';
    return this.#db.prepare(`SELECT * FROM events${clause} ORDER BY at DESC`).all(...params).map(rowToEvent);
  }

  // --- settings -----------------------------------------------------------
  async getSettings() {
    await this.#open();
    return this.#readSettings();
  }

  async setSettings(patch) {
    await this.#open();
    return this.#tx(() => {
      for (const key of SETTINGS_KEYS) if (patch[key] !== undefined) this.#setSetting(key, patch[key]);
      return this.#readSettings();
    });
  }

  // --- contexts -----------------------------------------------------------
  async getContexts() {
    await this.#open();
    return this.#db.prepare('SELECT * FROM contexts').all().map(rowToContext);
  }

  async createContext({ label }) {
    await this.#open();
    return this.#tx(() => {
      if (this.#db.prepare('SELECT 1 FROM contexts WHERE archived_at IS NULL AND label = ?').get(label)) {
        throw domainError(ERR_CONTEXT_EXISTS, `context already exists: ${label}`);
      }
      const sortOrder = this.#db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM contexts').get().m + 1;
      const ctx = { id: randomUUID(), label, sortOrder, archivedAt: null };
      this.#db.prepare('INSERT INTO contexts(id, label, sort_order, archived_at) VALUES (?, ?, ?, ?)').run(ctx.id, label, sortOrder, null);
      return ctx;
    });
  }

  async updateContext(id, { label, sortOrder, archived }) {
    await this.#open();
    return this.#tx(() => {
      const row = this.#db.prepare('SELECT * FROM contexts WHERE id = ?').get(id);
      if (!row) throw domainError(ERR_CONTEXT_NOT_FOUND, 'context not found');
      const next = {
        label: label !== undefined ? label : row.label,
        sortOrder: sortOrder !== undefined ? sortOrder : row.sort_order,
        archivedAt: archived !== undefined ? (archived ? new Date().toISOString() : null) : row.archived_at,
      };
      this.#db.prepare('UPDATE contexts SET label = ?, sort_order = ?, archived_at = ? WHERE id = ?').run(next.label, next.sortOrder, next.archivedAt, id);
      return { id, ...next };
    });
  }

  // --- projects -----------------------------------------------------------
  async getProjects() {
    await this.#open();
    const map = {};
    for (const r of this.#db.prepare('SELECT * FROM projects').all()) map[r.slug] = rowToProject(r);
    return map;
  }

  // Create only if absent, logging project_created in the same transaction.
  async createProject({
    name,
    outcome = null,
    status = PROJECT_STATUS_ACTIVE,
    reviewCadenceDays = DEFAULT_REVIEW_CADENCE_DAYS,
  }) {
    await this.#open();
    return this.#tx(() => {
      const existing = this.#db.prepare('SELECT * FROM projects WHERE slug = ?').get(name);
      if (existing) return rowToProject(existing);
      const meta = { name, outcome, status, reviewCadenceDays, lastReviewedAt: null };
      this.#db
        .prepare('INSERT INTO projects(slug, name, outcome, status, review_cadence_days, last_reviewed_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(name, meta.name, meta.outcome, meta.status, meta.reviewCadenceDays, meta.lastReviewedAt);
      this.#insertEvent({ projectId: name, type: 'project_created', payload: { name } });
      return meta;
    });
  }

  // Upsert metadata (creating a default row if none), applying a rename onto the
  // slug, and logging project_reviewed / project_edited. The task-side cascade
  // of a rename (retagging tasks) is the caller's, not the store's.
  async updateProject(slug, { outcome, status, reviewCadenceDays, markReviewedNow, renamedTo } = {}) {
    await this.#open();
    return this.#tx(() => {
      const existing = this.#db.prepare('SELECT * FROM projects WHERE slug = ?').get(slug);
      const meta = existing
        ? rowToProject(existing)
        : { name: slug, outcome: null, status: PROJECT_STATUS_ACTIVE, reviewCadenceDays: DEFAULT_REVIEW_CADENCE_DAYS, lastReviewedAt: null, archivedAt: null };
      if (outcome !== undefined) meta.outcome = outcome;
      if (status !== undefined) meta.status = status;
      if (reviewCadenceDays !== undefined) meta.reviewCadenceDays = reviewCadenceDays;
      if (markReviewedNow) meta.lastReviewedAt = new Date().toISOString();
      const finalSlug = renamedTo || slug;
      if (renamedTo) meta.name = renamedTo;
      if (renamedTo && renamedTo !== slug) {
        this.#db.prepare('DELETE FROM projects WHERE slug = ?').run(slug);
        this.#renameSubprojects(slug, renamedTo);
      }
      this.#db
        .prepare(
          'INSERT INTO projects(slug, name, outcome, status, review_cadence_days, last_reviewed_at, archived_at) VALUES (?, ?, ?, ?, ?, ?, ?) ' +
            'ON CONFLICT(slug) DO UPDATE SET name = excluded.name, outcome = excluded.outcome, status = excluded.status, ' +
            'review_cadence_days = excluded.review_cadence_days, last_reviewed_at = excluded.last_reviewed_at, archived_at = excluded.archived_at',
        )
        .run(finalSlug, meta.name, meta.outcome, meta.status, meta.reviewCadenceDays, meta.lastReviewedAt, meta.archivedAt);
      this.#insertEvent({ projectId: finalSlug, type: markReviewedNow ? 'project_reviewed' : 'project_edited', payload: {} });
      return { id: finalSlug, ...meta };
    });
  }

  #renameSubprojects(from, to) {
    const subprojects = this.#db.prepare(`SELECT slug FROM projects WHERE ${SUBPROJECT_WHERE}`).all(...buildSubprojectArgs(from));
    for (const { slug } of subprojects) {
      const renamed = to + slug.slice(from.length);
      this.#db.prepare('UPDATE projects SET slug = ?, name = ? WHERE slug = ?').run(renamed, renamed, slug);
    }
  }

  /**
   * A project with no task exists only here, so this is what archives it.
   * Answers how many rows it marked.
   */
  async setProjectArchived(slug, archived) {
    await this.#open();
    return this.#tx(() => {
      const archivedAt = archived ? new Date().toISOString() : null;
      const { changes } = this.#db
        .prepare(`UPDATE projects SET archived_at = ? WHERE ${PROJECT_TREE_WHERE}`)
        .run(archivedAt, ...buildProjectTreeArgs(slug));
      return Number(changes);
    });
  }

  // --- test / lifecycle helpers -------------------------------------------
  // Wipe every table but keep meta.import_done, so a between-tests reset gives a
  // clean store without re-seeding from the stale JSON import source.
  async clear() {
    await this.#open();
    this.#tx(() => {
      for (const table of ['events', 'contexts', 'projects', 'settings']) this.#db.prepare(`DELETE FROM ${table}`).run();
    });
  }

  close() {
    this.#db?.close();
    this.#db = null;
    this.#ready = null;
  }
}

async function readJsonStore(path) {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

export {
  DEFAULT_SETTINGS,
  PROJECT_STATUS_ACTIVE,
  PROJECT_STATUSES,
  DEFAULT_REVIEW_CADENCE_DAYS,
  ERR_CONTEXT_EXISTS,
  ERR_CONTEXT_NOT_FOUND,
};
