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

  // --- write routes (POST /tasks…) ---
  addTask(body) {
    return this.#json('POST', '/tasks', body);
  }
  start(uuid) {
    return this.#json('POST', `/tasks/${uuid}/start`);
  }
  stop(uuid) {
    return this.#json('POST', `/tasks/${uuid}/stop`);
  }
  done(uuid) {
    return this.#json('POST', `/tasks/${uuid}/done`);
  }
  someday(uuid) {
    return this.#json('POST', `/tasks/${uuid}/someday`);
  }
  next(uuid) {
    return this.#json('POST', `/tasks/${uuid}/next`);
  }
  // The SPA write tree's tickle — what the dashboard row's date form posts.
  // Distinct from setTickler(), which is the /api/v1 twin; both defer a task.
  tick(uuid, date) {
    return this.#json('POST', `/tasks/${uuid}/tick`, { date });
  }
  annotate(uuid, note) {
    return this.#json('POST', `/tasks/${uuid}/annotate`, { note });
  }
  denotate(uuid, body) {
    return this.#json('POST', `/tasks/${uuid}/denotate`, body);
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

  // GET /api/v1/tasks with an optional query object (e.g. { search, tag }).
  listTasks(query = {}) {
    const qs = new URLSearchParams(query).toString();
    return this.#json('GET', `/api/v1/tasks${qs ? `?${qs}` : ''}`);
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

  // --- Workflow verbs (POST /api/v1/tasks/*) ---
  capture(description) {
    return this.#json('POST', '/api/v1/tasks/capture', { description });
  }
  clarify(body) {
    return this.#json('POST', '/api/v1/tasks/clarify', body);
  }
  // Defer an EXISTING task into the tickler — the "set" half of the pair, and
  // the only route for it (a second spelling under /gtd/ used to shadow it).
  setTickler(uuid, date) {
    return this.#json('POST', `/api/v1/tasks/${uuid}/tickler`, { date });
  }
}
