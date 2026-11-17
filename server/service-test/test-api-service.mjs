// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Request primitives over the REST surface — one typed method per endpoint,
// each fires a single request and returns { status, body }. No composition, no
// assertions (that's the spec's job). Specs arrange and act through these.

export class TestApiService {
  #baseUrl;

  constructor(baseUrl) {
    this.#baseUrl = baseUrl;
  }

  async #json(method, path, body) {
    const res = await fetch(this.#baseUrl + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }

  // --- write routes (all /api/v1) ---
  start(uuid) {
    return this.#json('POST', `/api/v1/tasks/${uuid}/start`);
  }
  stop(uuid) {
    return this.#json('POST', `/api/v1/tasks/${uuid}/stop`);
  }
  done(uuid) {
    return this.#json('POST', `/api/v1/tasks/${uuid}/complete`);
  }
  someday(uuid) {
    return this.#json('PATCH', `/api/v1/tasks/${uuid}`, { status: 'someday' });
  }
  next(uuid) {
    return this.#json('PATCH', `/api/v1/tasks/${uuid}`, { status: 'next' });
  }
  tick(uuid, date) {
    return this.#json('POST', `/api/v1/tasks/${uuid}/tickler`, { date });
  }
  // POST /api/v1/tasks/:id/reopen — body { bucket?, waitingOn? }.
  reopen(uuid, body = {}) {
    return this.#json('POST', `/api/v1/tasks/${uuid}/reopen`, body);
  }
  // POST /api/v1/tasks/:id/flowstage — body { stage }; files the task in the
  // bucket the stage implies (merged completes it).
  setFlowStage(uuid, stage) {
    return this.#json('POST', `/api/v1/tasks/${uuid}/flowstage`, { stage });
  }
  // POST /api/v1/tasks/:id/flowstage/block — body { on, note? }; files the
  // flow task in waiting on `on`, keeping its stage.
  blockFlowTask(uuid, body) {
    return this.#json('POST', `/api/v1/tasks/${uuid}/flowstage/block`, body);
  }
  // POST /api/v1/tasks/:id/flowstage/unblock — re-files the task in its
  // stage's own bucket and blocker.
  unblockFlowTask(uuid) {
    return this.#json('POST', `/api/v1/tasks/${uuid}/flowstage/unblock`);
  }
  // POST /api/v1/tasks/:id/move — body { before } or { after }: an anchor uuid
  // the task is placed directly above or below in the work order.
  moveTask(uuid, placement) {
    return this.#json('POST', `/api/v1/tasks/${uuid}/move`, placement);
  }
  annotate(uuid, note) {
    return this.#json('POST', `/api/v1/tasks/${uuid}/annotate`, { note });
  }
  denotate(uuid, body) {
    return this.#json('POST', `/api/v1/tasks/${uuid}/denotate`, body);
  }

  // --- read surface ---
  dashboard() {
    return this.#json('GET', '/api/v1/dashboard');
  }

  // GET /api/v1/done — the completed-task window (query: { days }). Named
  // apart from done(uuid), which is the POST that closes a task.
  doneList(query = {}) {
    const qs = new URLSearchParams(query).toString();
    return this.#json('GET', `/api/v1/done${qs ? `?${qs}` : ''}`);
  }

  inbox() {
    return this.#json('GET', '/api/v1/tasks/inbox');
  }

  // GET /api/v1/tasks/reference — the project reference cards ({ count, items }).
  reference() {
    return this.#json('GET', '/api/v1/tasks/reference');
  }

  // GET /api/v1/tasks/ready — the record route (a bare array of next records),
  // apart from ready() above, which is the decorated view model.
  readyRecords(query = {}) {
    const qs = new URLSearchParams(query).toString();
    return this.#json('GET', `/api/v1/tasks/ready${qs ? `?${qs}` : ''}`);
  }

  // GET /api/v1/tasks/today — the record route ({ inboxCount, ready, overdue }),
  // apart from today() above, which is the decorated view model.
  todayRecords() {
    return this.#json('GET', '/api/v1/tasks/today');
  }

  // GET /api/v1/today — the Today page's decorated view model
  // ({ inboxCount, ready, overdue }).
  today() {
    return this.#json('GET', '/api/v1/today');
  }

  // GET /api/v1/ready — decorated next-bucket rows (query:
  // { context, max_energy, max_minutes }), each carrying its raw record.
  ready(query = {}) {
    const qs = new URLSearchParams(query).toString();
    return this.#json('GET', `/api/v1/ready${qs ? `?${qs}` : ''}`);
  }

  // GET /api/v1/project/:id — one project's metadata plus its decorated task
  // rows. Named apart from the record route GET /api/v1/projects/:id.
  projectView(id) {
    return this.#json('GET', `/api/v1/project/${encodeURIComponent(id)}`);
  }

  // GET /api/v1/review/weekly — the Weekly review page's decorated view model
  // ({ inboxCount, agingInbox, agingWaiting, agingSomeday, stuckProjects,
  // overdueProjects }). Singular `/review/`, mirroring the record route below.
  reviewWeekly() {
    return this.#json('GET', '/api/v1/review/weekly');
  }

  // GET /api/v1/reviews/weekly — the record route beside it ({ steps, report,
  // current }), whose rows are task records rather than decorated rows.
  reviewsWeekly() {
    return this.#json('GET', '/api/v1/reviews/weekly');
  }

  // GET /api/v1/tasks/tickler — the deferred (asleep) set.
  tickler() {
    return this.#json('GET', '/api/v1/tasks/tickler');
  }

  // POST /api/v1/tasks/tickler — create a NEW task straight into the tickler.
  addTickler(description, date) {
    return this.#json('POST', '/api/v1/tasks/tickler', { description, date });
  }

  // GET /api/v1/contract — the .taskrc contract status (version + who
  // configured the store + what it is missing).
  contract() {
    return this.#json('GET', '/api/v1/contract');
  }

  // GET /api/v1/flow/stages — the ordered coding-work flow stages ({ stages }).
  flowStages() {
    return this.#json('GET', '/api/v1/flow/stages');
  }

  // GET /api/v1/flow/tasks — staged tasks as records grouped by stage
  // ({ stages: [{ stage, tasks }] }); query { gtdparent, project, stage }.
  flowTasks(query = {}) {
    const qs = new URLSearchParams(query).toString();
    return this.#json('GET', `/api/v1/flow/tasks${qs ? `?${qs}` : ''}`);
  }

  flowProgress(query = {}) {
    const qs = new URLSearchParams(query).toString();
    return this.#json('GET', `/api/v1/flow/progress${qs ? `?${qs}` : ''}`);
  }

  // GET /api/v1/tasks with an optional query object (e.g. { search, tag }).
  listTasks(query = {}) {
    const qs = new URLSearchParams(query).toString();
    return this.#json('GET', `/api/v1/tasks${qs ? `?${qs}` : ''}`);
  }

  // GET /api/v1/tasks/:id — one task by uuid (full or leading prefix).
  getTask(id) {
    return this.#json('GET', `/api/v1/tasks/${encodeURIComponent(id)}`);
  }

  // GET /api/v1/tasks/:id/children — a card's child tasks as records
  // ({ card, children, progress }).
  children(id) {
    return this.#json('GET', `/api/v1/tasks/${encodeURIComponent(id)}/children`);
  }

  // GET /api/v1/card/:id — the Card page's decorated view model
  // ({ card, progress, tasks }). Named apart from the record route above.
  cardView(id) {
    return this.#json('GET', `/api/v1/card/${encodeURIComponent(id)}`);
  }

  // GET /api/v1/flow?card= — the Flow board's decorated view model
  // ({ flowStages, cards, columns }).
  flowView(query = {}) {
    const qs = new URLSearchParams(query).toString();
    return this.#json('GET', `/api/v1/flow${qs ? `?${qs}` : ''}`);
  }

  // POST /api/v1/tasks/bulk/preview — body is the filter ({ status, project,
  // tag, search, gtdparent }); answers the matched { uuid, description } rows.
  bulkPreview(filter = {}) {
    return this.#json('POST', '/api/v1/tasks/bulk/preview', filter);
  }

  // POST /api/v1/tasks/bulk — body { uuids, ...PATCH body fields }; answers the
  // per-uuid results.
  bulkModify(body) {
    return this.#json('POST', '/api/v1/tasks/bulk', body);
  }

  // --- /api/v1 GTD contract (the PATCH tag/attribute path) ---
  patchTask(id, body) {
    return this.#json('PATCH', `/api/v1/tasks/${id}`, body);
  }

  // The GTD "drop" — Taskwarrior has no cancel, so this deletes (recoverable
  // until purge).
  drop(id) {
    return this.#json('POST', `/api/v1/tasks/${id}/drop`);
  }

  // POST /api/v1/tasks — the dashboard's quick-add (an inbox task by title).
  createTask(title) {
    return this.#json('POST', '/api/v1/tasks', { title });
  }

  // --- Workflow verbs (POST /api/v1/tasks/*) ---
  capture(description) {
    return this.#json('POST', '/api/v1/tasks/capture', { description });
  }
  clarify(body) {
    return this.#json('POST', '/api/v1/tasks/clarify', body);
  }
  // Defer an EXISTING task into the tickler — the "set" half of the pair, and
  // the only route for it (a second spelling under /gtd/ used to shadow it).
  setTickler(uuid, date, refile = {}) {
    return this.#json('POST', `/api/v1/tasks/${uuid}/tickler`, { date, ...refile });
  }

  // --- sidecar-backed surfaces (events / settings / contexts / projects) ---
  events(query = {}) {
    const qs = new URLSearchParams(query).toString();
    return this.#json('GET', `/api/v1/events${qs ? `?${qs}` : ''}`);
  }
  getSettings() {
    return this.#json('GET', '/api/v1/settings');
  }
  patchSettings(body) {
    return this.#json('PATCH', '/api/v1/settings', body);
  }
  getContexts(query = {}) {
    const qs = new URLSearchParams(query).toString();
    return this.#json('GET', `/api/v1/contexts${qs ? `?${qs}` : ''}`);
  }
  createContext(label) {
    return this.#json('POST', '/api/v1/contexts', { label });
  }
  patchContext(id, body) {
    return this.#json('PATCH', `/api/v1/contexts/${id}`, body);
  }
  getProjects() {
    return this.#json('GET', '/api/v1/projects');
  }
  getArchivedProjects() {
    return this.#json('GET', '/api/v1/projects/archived');
  }
  archiveProject(id) {
    return this.#json('POST', `/api/v1/projects/${encodeURIComponent(id)}/archive`);
  }
  restoreProject(id) {
    return this.#json('POST', `/api/v1/projects/${encodeURIComponent(id)}/restore`);
  }
  createProject(body) {
    return this.#json('POST', '/api/v1/projects', body);
  }
  patchProject(id, body) {
    return this.#json('PATCH', `/api/v1/projects/${id}`, body);
  }
}
