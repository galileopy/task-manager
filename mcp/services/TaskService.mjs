import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

const HERE = dirname(fileURLToPath(import.meta.url));
// workspace/mcp/services -> workspace/mcp -> workspace -> tasks (data root).
// Fallback only: TASKRC is set via env at both runtime entrypoints.
const REPO_ROOT = resolve(HERE, '../../..');

// Attributes `modify` will set/clear. Native TW attrs plus the GTD UDAs
// (note `gtdparent`, not `parent` — `parent` is a reserved core attribute).
// Anything outside this set in a spec is ignored, so the API layer can hand
// us a loose object without leaking unexpected keys onto the CLI.
const MODIFY_ATTRS = new Set([
  'description',
  'project',
  'due',
  'wait',
  'priority',
  'context',
  'estimate',
  'energy',
  'waitingon',
  'gtdnote',
  'gtdparent',
]);

// Taskwarrior `status:` values used as filters across queries.
const STATUS = { PENDING: 'pending', ALL: 'all' };

// rc flags every invocation needs (no shell, no confirmation prompts).
const RC_CONFIRMATION_OFF = 'rc.confirmation=off';
// `export` without this emits newline-delimited objects, not a JSON array.
const RC_JSON_ARRAY_ON = 'rc.json.array=on';

/**
 * Thin wrapper around the Taskwarrior CLI. Constructed once in the
 * composition root and injected into every tool. No tool reads
 * process.env or shells out on its own.
 */
export class TaskService {
  constructor({ taskBin, taskrc } = {}) {
    this.taskBin = taskBin || process.env.TASK_BIN || 'task';
    this.taskrc = taskrc || process.env.TASKRC || join(REPO_ROOT, '.taskrc');
  }

  // execFile (no shell) — args are passed as an array, so no injection risk.
  async #run(args) {
    const { stdout } = await execFileAsync(
      this.taskBin,
      [`rc:${this.taskrc}`, RC_CONFIRMATION_OFF, ...args],
      { encoding: 'utf8' },
    );
    return stdout;
  }

  async export(filter = []) {
    const out = await this.#run([RC_JSON_ARRAY_ON, ...filter, 'export']);
    return JSON.parse(out || '[]');
  }

  async list({ status = STATUS.PENDING, project, tag, limit } = {}) {
    const filter = [];
    if (status && status !== STATUS.ALL) filter.push(`status:${status}`);
    if (project) filter.push(`project:${project}`);
    if (tag) filter.push(`+${tag}`);
    let tasks = await this.export(filter);
    if (limit) tasks = tasks.slice(0, limit);
    return tasks;
  }

  async add(description, { project, tags = [], priority, due } = {}) {
    const args = ['add', description];
    if (project) args.push(`project:${project}`);
    // Tags via the `tags:` attribute (comma list), NOT positional `+tag` args.
    // A hyphenated `+gc-refine` is parsed as replacement description text here,
    // clobbering the description and dropping the tag (same quirk as modify()).
    if (tags.length) args.push(`tags:${tags.join(',')}`);
    if (priority) args.push(`priority:${priority}`);
    if (due) args.push(`due:${due}`);
    const out = await this.#run(args);
    const m = /Created task (\d+)/.exec(out);
    if (m) {
      const [task] = await this.export([m[1]]);
      if (task) return task;
    }
    return { message: out.trim() };
  }

  async #command(uuid, command, extra = []) {
    await this.#run([uuid, command, ...extra]);
    const [task] = await this.export([uuid]);
    return task ?? null;
  }

  done(uuid) {
    return this.#command(uuid, 'done');
  }

  start(uuid) {
    return this.#command(uuid, 'start');
  }

  stop(uuid) {
    return this.#command(uuid, 'stop');
  }

  annotate(uuid, note) {
    return this.#command(uuid, 'annotate', [note]);
  }

  /**
   * `task <uuid> modify ...` — set/clear attributes and add/remove tags in one
   * call. `spec` may carry `addTags`/`removeTags` (string arrays → `+t`/`-t`)
   * plus any keys in MODIFY_ATTRS; a `null`/`''` value clears that field
   * (`key:`). Unknown keys are ignored. Re-exports and returns the task.
   * Existing signatures are untouched, so the standalone MCP and the current
   * write routes keep working.
   */
  async modify(uuid, spec = {}) {
    const { addTags = [], removeTags = [], ...attrs } = spec;
    const extra = [];
    for (const [key, value] of Object.entries(attrs)) {
      if (!MODIFY_ATTRS.has(key)) continue;
      extra.push(value === null || value === '' ? `${key}:` : `${key}:${value}`);
    }
    // Tag edits go through the `tags:` attribute (full-set replacement), NOT
    // `+t`/`-t` tokens. In this Taskwarrior a hyphenated `+gc-refine` token is
    // parsed as replacement description text rather than a tag, so it silently
    // clobbers the description and never adds the tag. Read the current tags,
    // apply add/remove as a set, and write the whole list back — the `tags:`
    // form handles hyphenated tags correctly. `tags:` (empty) clears them all.
    if (addTags.length || removeTags.length) {
      const [current] = await this.export([uuid]);
      const remove = new Set(removeTags);
      const tags = new Set((current?.tags || []).filter((t) => !remove.has(t)));
      for (const t of addTags) if (!remove.has(t)) tags.add(t);
      extra.push(`tags:${[...tags].join(',')}`);
    }
    // `task <uuid> modify` with no mods is an error; treat an empty spec as a
    // no-op read so callers can PATCH with nothing and still get the task back.
    if (extra.length === 0) {
      const [task] = await this.export([uuid]);
      return task ?? null;
    }
    return this.#command(uuid, 'modify', extra);
  }

  /**
   * `task <uuid> delete` — the GTD "drop". Deleted tasks still export (with
   * `status:deleted`), so the serializer can surface them as `dropped`.
   */
  delete(uuid) {
    return this.#command(uuid, 'delete');
  }

  async projects() {
    const tasks = await this.export([`status:${STATUS.PENDING}`]);
    const counts = {};
    for (const t of tasks) {
      const p = t.project || '(none)';
      counts[p] = (counts[p] || 0) + 1;
    }
    return Object.entries(counts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([project, count]) => ({ project, count }));
  }

  /**
   * A frozen, read-only facade over this service — the query methods only,
   * no mutations. Inject this into surfaces that must never write (the HTML
   * render path) so "the page can't mutate tasks" is structural, not a
   * convention to be remembered.
   */
  readOnly() {
    return Object.freeze({
      export: (filter) => this.export(filter),
      list: (opts) => this.list(opts),
      projects: () => this.projects(),
    });
  }
}
