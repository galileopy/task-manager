# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

A single Node/Express app (`server.mjs`) that serves two surfaces from the same Taskwarrior data:

1. **`GET /`** — a static Elm app (`../app/dashboard.html` mounting the compiled `../app/dashboard-elm.js`, source `../app/src/Dashboard.elm`) hydrated by **`GET /api/v1/dashboard`** (JSON view model). The server no longer renders HTML for the homepage.
2. **`POST /mcp`** — an MCP server exposing the task manager as tools (Streamable HTTP). The tools live in `../mcp/tools/` and are registered in `../mcp/server.mjs` (`buildTools`); each has a matching REST route (transport parity — see Architecture).

ESM throughout (`.mjs`, `"type": "module"`). Part of the `tasks-workspace` **pnpm workspace** under `../` (`@task-manager/mcp`, `@task-manager/shared`, `@task-manager/app`, plus the design-stage `orchestrator/`) — see `../CLAUDE.md`. No TypeScript, no linter configured.

**Tests** live in `service-test/` (`*.service-spec.mjs`, `node --test`, `npm test` — `NODE_ENV=test` is enforced by `service-test.config.mjs`). The harness boots a real `createApp` against a **disposable** store (`test-store.mjs`) and drives **both** the REST routes (`test-api-service.mjs`) and the MCP tools (`test-mcp-client.mjs`), so it verifies the transport-parity invariant, not just one side. The workspace-level Playwright E2E suite (`../e2e/`) covers the browser write path.

> **Stale templates:** `views/*.hbs` + the express-handlebars engine registration in `server.mjs` are **dormant** — no route calls `res.render`; `GET /` serves the static SPA. They describe the pre-SPA server-rendered shape and are kept only as rotting reference. Don't wire new behaviour through them.

## Architecture

**One service layer backs every surface.** The MCP core (`TaskService`, the tools, and the `registerMcp` wiring) lives in the sibling workspace package `@task-manager/mcp` (`../mcp/`) — also installed as a stdio MCP (`claude mcp` server `tasks`). This app imports `registerMcp` from `@task-manager/mcp` and `TaskService` from `@task-manager/mcp/service`. `../mcp/services/TaskService.mjs` is the single wrapper around the Taskwarrior CLI (async `execFile`, read + write — `export/list/add/done/start/stop/annotate/projects`). `server.mjs` constructs exactly one `TaskService` (`const tasks = new TaskService()`) and shares it three ways: the MCP tools get the full instance (`registerMcp(app, { tasks })`), the dashboard **read** path gets a frozen **read-only view** (`const view = tasks.readOnly()` — exposes only `export/list/projects`), and the **write** routes (below) use the full instance directly. So the read path structurally cannot mutate tasks, while everything funnels through one source of truth for how the `task` binary is invoked (the `rc:$TASKRC`, `rc.json.array=on`, `rc.confirmation=off` flags and JSON parsing all live in `TaskService`).

**Dashboard data pipeline** (`server.mjs`, async): `GET /api/v1/dashboard` → `buildViewModel(view)` → `partition(view)` runs the two pending-task exports **plus `TaskService.tickler()`** in parallel (`Promise.all`) and splits them into `active / next / inbox / waiting / someday / reference` by the `start.any:` filter and the **shared classifier** `classifyState` (`@task-manager/mcp/gtd-state`) — the one reading behind `TaskService.inbox()`, the REST `/tasks/inbox` route, and the serializer's `statusOf`. **Any pending task with no GTD-state tag falls into `inbox`** — bare OR carrying only topic tags — so a capture is never dropped (a still-asleep tickler is the one exclusion, held out via `isDeferredFutureTw`). Before the classifier was shared, `partition` gated its fallthrough on `tags.size === 0` and dropped topic-tagged captures the REST route still showed (bug 1e131cf6). **The tickler tab is a service read, not a filter here** — a task defers two ways and they land in different TW statuses (a future `wait` → `status:waiting`, so it isn't in the pending export at all; a `+tick` dated by `due` alone → still `status:pending`). `TaskService.tickler()` owns that union, and the REST `/tasks/tickler` route and the `list_tickler` tool read the same one. Spelling the set as a `status:waiting` export — as all three surfaces once did — held a due-only tickler out of every bucket *and* out of the tab, so it appeared nowhere (bug f37e3def). → `decorateTask()` computes due/started labels, pills, urgency, and the sort fields `project`/`urgency`/`dueISO`/`rank`. The view model is **flat, not project-grouped**:

```
{ dateStr,
  flowStages: [...],                                      // the ordered flow stages a row's flowStage is one of
  inProgress: { count, tasks: [decorated] },              // started tasks, pinned on top
  states:  { next:[…], inbox:[…], waiting:[…], someday:[…], reference:[…], tickler:[…] },  // one flat list per bucket
  counts:  { next, inbox, waiting, someday, reference, tickler } }  // full per-bucket totals (chip badges)
```

The client (`../app/src/Dashboard.elm`, compiled to `../app/dashboard-elm.js`) renders one unified table: In-progress on top, then a single list driven by three querystring-persisted controls — a single-select **state** chip (`next|inbox|waiting|someday`), a page-wide **project scope** (`../app/src/ProjectScope.elm`: Only / Hide per project, subprojects included, narrowing every bucket and chip count at once), and a per-chip **sort** (`rank` default / `due` / `project` / `urgency`). Grouping and per-list sort are now the client's job; the server just supplies the flat lists + sort fields. Sorted by `rank` — the manual work order, `rank` on each row, unranked rows after ranked ones by urgency — each row gets move up / down buttons that post `POST /api/v1/tasks/:id/move` (`TaskService.move`, parity `move_task`) and reorder the list locally before the write lands; the list pages 5 / 10 / 50 / all per chip, client-side. (Grouping-by-project was removed; `groupByProject` is gone.)

**Done page data** (`server.mjs`): `GET /api/v1/done?days=` → `buildDoneModel(view, days)` exports `status:completed` (plus `end.after:` when the window is bounded), sorts most-recently-closed first, caps the row count, and decorates each row with `decorateTask(..., VARIANT_DONE)` — the **same row shape** as the dashboard buckets, which is what lets `../app/src/Done.elm` reuse the shared catalog table (`../app/src/Catalog.elm`: row decoder, project/tag/search filters, sorters, row cells). The done variant drops the due labelling and the GTD state pill (both describe a task still in flight) and puts "done \<when\>" in `metaBits`. Payload: `{ days, total, truncated, tasks }` — `truncated` says the cap bit, and the page prints it rather than showing a short list silently. Read-only: closed rows carry no actions. MCP parity for reading closed work is `list_tasks` with `status: "completed"`.

**Page view models** (`server.mjs`): `GET /api/v1/today`, `GET /api/v1/ready?context&max_energy&max_minutes`, `GET /api/v1/project/:id` and `GET /api/v1/review/weekly` return **the same decorated row shape** as the dashboard and Done, so the Today / Ready / Project-detail pages render the shared catalog table (`../app/src/CatalogTable.elm`) instead of their own card list. Two stores of truth meet here and neither is duplicated: *selection* is expressed over task **records** (`toTaskRecord` — the shape carrying GTD status, context, energy, estimate) and lives in `gtd/select.mjs` (`readyTasks`, `overdueTasks`, `inboxCount`, `applyCapacityFilters`, `buildProject`, `allProjectSlugs`, `awakeRecords`, `agingOf`, `isOverdueForReview`), shared with the record endpoints under `/api/v1/tasks/*` and `/api/v1/projects/*` in `gtd/api.mjs`; *decoration* is `decorateTask` and needs the raw Taskwarrior export. So each builder exports pending once (`pendingSnapshot`, with `rc.context=none` to match the record endpoints), derives the records from it, and decorates the raw counterpart of whatever the record filters selected. A view model that re-spelled a filter would drift from the record endpoint it mirrors, which is why `gtd/select.mjs` exists at all. Ready and project rows additionally carry `record` — the raw task — because those pages' edit modals write fields the decorated row doesn't carry. The **weekly review** is the same pattern one level up: `GET /api/v1/review/weekly` returns `{ inboxCount, agingInbox, agingWaiting, agingSomeday, stuckProjects, overdueProjects }` with the three aging lists as decorated rows — so the review renders the writable catalog table and an item can be processed where it is flagged — and the two project lists as project rows (the `GET /api/v1/projects` shape, which `../app/src/ProjectTable.elm` decodes). It mirrors the record route `GET /api/v1/reviews/weekly` in `gtd/api.mjs`, which stays as-is for parity; the selection both read (`awakeRecords`, `agingOf`, `isOverdueForReview`) moved into `gtd/select.mjs` so neither spells an aging filter or the review-cadence test itself. Ready's boot lists (contexts / projects / settings) stay their own GETs: they don't change per filter change, and the ready fetch re-runs on every one. Someday / Tickler / Waiting / Reference get **no** endpoint — they read their bucket out of `GET /api/v1/dashboard`. The **Card page** does get one: `GET /api/v1/card/:id` returns `{ card, progress, flowStages, tasks }` — the card and its chain (every non-deleted task whose `gtdparent` is the card, in `[n/N]` title-prefix order, completed steps decorated as done) as decorated rows. It reads `TaskService.children`, the same call behind the record route `GET /api/v1/tasks/:id/children` and the `list_children` tool, so the order and the `{ done, total }` progress are the service's; an unknown card is a 404. The page groups the rows by `flowStage` in `flowStages` order (unstaged first) and each row's "Advance to <stage>" menu item posts `POST /api/v1/tasks/:id/flowstage` — `TaskService.setFlowStage`, parity `set_flowstage` — which writes the stage and files the task in the bucket the store files that stage under (the last stage completes it). The stages are the user's: `TaskService.flowConfig()` reads them off the store's own `uda.flowstage.values`, with a stage's blocker in `flowstage.<stage>.waitingon` (none → next), and every view model carries that list as `flowStages`, so no page keeps a copy.

**Write API** (`server.mjs`): the SPA is interactive. Rows carry start/stop/done/someday buttons and an inline annotate form; a capture form sits at the top. They POST JSON to routes on the **full** `tasks` service — `POST /tasks` (add), `POST /tasks/:uuid/{done,start,stop}` (a small loop), `POST /tasks/:uuid/someday` (adds `someday`, strips `next`/`in`; barred for started tasks), `POST /tasks/:uuid/annotate` — each returning `{ ok, task }` (or 400/500 JSON). Mutations are POST-only (a GET could be prefetched) with JSON bodies, which forces a CORS preflight cross-origin pages can't satisfy — CSRF cover for a loopback service. **There is no auth, on purpose: the bind address is the access control.** A single-user local app doesn't want a login in front of its own task list — but that only holds while "local" is true, so the server listens on `127.0.0.1` (`resolveBindHost`, `HOST` to override). It used to call `app.listen(PORT)` with no host, which binds *every* interface: the store was readable and writable, unauthenticated, from anything on the same network (confirmed — a LAN-address `GET /api/v1/dashboard` answered 200). Note what the CSRF cover does *not* do: preflight stops a hostile **browser page**, never a direct client like `curl`. If you ever set `HOST` wider, auth stops being optional. `express.json()` is scoped to these routes (and separately inside `registerMcp` for `/mcp`). After any write the client refetches **`GET /api/v1/dashboard`** and re-renders, honoring the current querystring view (state/project/sort read from the URL, not from DOM). The page is an Elm `Browser.element`; querystring state flows in via flags and back out through a `pushQuery` port wired to `history.replaceState` in the host page.

**MCP pipeline**: `registerMcp(app, { tasks })` (`../mcp/server.mjs`) mounts `POST /mcp` as **stateless** Streamable HTTP — a fresh `McpServer` + transport per request (`sessionIdGenerator: undefined`), so there's no session map and no request-id collisions. Each tool is one class (stencil pattern): constructor takes `(tasks)`, exposes a zod `inputSchema` + `execute`, and the root registers it with `server.registerTool(name, { description, inputSchema: inputSchema.strict() }, execute.bind(tool))`. **Pass the schema object, never `inputSchema.shape`** — from a raw shape the SDK builds its own Zod object that *strips* unknown keys, so a misspelled argument was silently deleted before `execute()` saw it and the caller got a success for a write that never happened (no in-tool guard can catch that; the key is already gone). The strict object makes an unknown key a validation error that names it, and advertises `additionalProperties: false` so clients see the constraint. `unknown-params.service-spec.mjs` pins this for every registered tool. Tasks are referenced by **uuid** — a full UUID or a **leading** prefix (Taskwarrior matches the start of the UUID; a last-4 suffix does NOT resolve), never integer id.

## Setup on a fresh machine

The seven core read tools run against any stock Taskwarrior. Everything else needs the store to carry the **.taskrc contract** — the nine UDAs the modify / `/api/v1` PATCH / move path sets (without them `task modify gtdparent:..` errors), plus the urgency coefficients `TaskService.list()` and the dashboard rank by. Install it:

```bash
pnpm run setup                              # from the workspace root; idempotent (uses the default store)
TASKS_ROOT=/path/to/store pnpm run setup    # honours the same store resolution as the service
```

`../mcp/setup.mjs` provisions **both data homes**. For the Taskwarrior store: checks `task`, resolves the same store as `TaskService` (`@task-manager/mcp/config`), creates a minimal `.taskrc` if missing, then asks the service what the store already has (`contractStatus()`) before writing anything: a satisfied store is left alone, an older block of ours (`# contract-version=` below this build's) is swapped **in place** after a backup, a store with no block of ours that is missing or mis-setting keys gets the block appended, and a block from a newer build is never touched. It then moves every task still at a UDA value a contract version renamed (`VALUE_RENAMES` in `../mcp/contract.mjs` — v4's flow stage `inbox` → `queued`, v5's `reviewed` → `in-review`; a rename is skipped when the store's own stage list lacks the new name) through `TaskService.migrateValueRenames()`, on every run, so a store whose taskrc something else already upgraded is migrated too; with nothing left at an old value it writes nothing. For our app data: creates the app data dir and seeds an empty sidecar when missing (skipping the seed when a legacy sidecar is still waiting to migrate). See the contract section in `../CLAUDE.md` for what it owns and why it defers to the gtd plugin. For the GTD reports, contexts and aliases, run `/gtd:init` — those are the plugin's, not ours.

**Making the store the machine default (`pnpm run setup:default`):** a bare `task` (an agent unaware of the `claude-tasks` alias or where the config lives) reads only `~/.taskrc` — Taskwarrior has no cwd-based discovery. `--default` injects a marker-guarded `include <TASKS_ROOT>/.taskrc` into `~/.taskrc` **in place** (backs it up, appends so the store's `data.location` wins, idempotent), so `task` and `claude-tasks` resolve to the same store. It's a global change, opt-in and run once; plain `pnpm run setup` never touches `~/.taskrc`. Guarded: it refuses to repoint a `~/.taskrc` that already points at a *non-empty foreign* store unless `--force` (a backup is always made first). Resolve `TASKS_ROOT` explicitly on the CLI when you want a non-default store — a plain shell exports none, so it otherwise falls back to `$HOME` (i.e. `~/.taskrc` + `~/.task`).

**Reading the contract at runtime:** `GET /api/v1/contract` and the `store_contract` MCP tool both return `{ satisfied, missing, mismatched, source, installedVersion, expectedVersion, keys }` — `mismatched` names keys set to a value other than the contract's (an older contract's flow stages, say), which leaves the store unsatisfied just as a missing key does. Reach for either when a write fails on an unknown attribute or a disallowed UDA value, or a capped/urgency-sorted list comes back ignoring the GTD buckets — each means the store is missing part of the contract.

## Commands

Normally the app runs as a launchd service (see below), not by hand. For local iteration:

```bash
npm run dev      # node --watch server.mjs  (auto-reload on server.mjs changes)
npm start        # node server.mjs
```

Run by hand it defaults to `PORT=4173`; the launchd service overrides to `1024`.

Env vars — `PORT`, `TASK_BIN` (default `task`), and **two data homes**, resolved by
`@task-manager/mcp/config` (Taskwarrior is a dependency we wrap, not a place we store our
things):

- **The Taskwarrior store** (the dependency's data): **`TASKS_ROOT`** → `$XDG_DATA_HOME/tasks`
  → `$HOME` gives the taskrc (`<root>/.taskrc`) and data dir (`<root>/.task`). The `$HOME`
  fallback puts the root at `$HOME` itself, so it resolves to Taskwarrior's own defaults
  (`~/.taskrc` + `~/.task`) — a bare `task` and a bare `pnpm start` read the same store.
  `TASKRC` overrides the derived taskrc.
- **Our app data** (the sidecar + logs — our state, never inside `~/.task`): **`TASKS_APP_DATA`**
  → `$XDG_STATE_HOME/task-manager` → `~/.local/state/task-manager` gives the SQLite sidecar
  (`<appdata>/gtd-sidecar.db`) and logs (`<appdata>/logs`). `SIDECAR_PATH` names the historic
  sidecar path (the derived `.db` is its sibling); on first open the Sidecar imports once
  from that same-home `gtd-sidecar.json` if present, else from `legacySidecarPath`
  (`<root>/.task/gtd-sidecar.json`, the pre-split location), then never re-seeds (see below).

Optional `WORKBENCH_DIR` mounts a Task Workbench's `assets/` under `/assets`.

The entrypoint calls `assertStoreReady` before it listens and **exits 1 with a fixable
message** if the root holds no store, or if an overridden `TASKRC` and the root disagree
about where the store is. That second check exists because the Sidecar treats a missing
file as a fresh store (right on a genuine first run) — so without it, a drifted root
boots looking healthy with your tasks and an empty sidecar: default thresholds, no
event history. It prints the resolved store on startup; read that line first when
something looks empty.

MCP smoke test (the endpoint speaks JSON-RPC over HTTP, not plain GET):

```bash
curl -s http://localhost:1024/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"curl","version":"0"}}}'
```

Expect a result naming `taskwarrior-mcp`; then `tools/list` returns the twenty-nine tools.

## Auto-start: launchd service

The app runs continuously as a per-user LaunchAgent on **`http://localhost:1024`** (page at `/`, MCP at `/mcp`).

- **plist:** `~/Library/LaunchAgents/com.galileo.current-tasks.plist`
- **label:** `com.galileo.current-tasks`
- **what it runs:** `node --watch --watch-path=server.mjs server.mjs`, `WorkingDirectory` = this dir.
- **env:** `PORT=1024`, `TASK_BIN=/opt/homebrew/bin/task`, `TASKS_ROOT=$HOME`, `TASKRC=~/.taskrc`, `TASKS_APP_DATA=~/.local/state/task-manager`, `WORKBENCH_DIR=<...>`, plus a fixed `PATH`. `TASKS_APP_DATA` is pinned because the sparse launchd env carries no `HOME`/`XDG` to resolve our app data dir from at boot.
- **lifecycle:** `RunAtLoad` + `KeepAlive` are both true — it starts at login and launchd relaunches it **if the process exits**.
- **logs:** `launchd.out.log` and `launchd.err.log` in this directory.

**The plist is generated, not hand-written.** `service/` holds a portable installer: `buildServiceSpec(env)` (`service/spec.mjs`) derives the entry, working dir and env from `@task-manager/mcp/config` + the repo's own location, and per-platform adapters (`service/adapters/{launchd,systemd,windows}.mjs`) render the native unit. Drive it via `pnpm service <cmd>` (or `node server/service/service.mjs <cmd>`):

```bash
pnpm service print      # render the unit to stdout (writes nothing) — uses the default store
pnpm service install     # write + load/enable it
pnpm service status      # what the platform knows about it
pnpm service uninstall
```

This is what makes the repo relocatable: after moving the checkout, `pnpm service install` regenerates a unit with the new paths instead of a hand-edited plist. On the default install no env is needed — the generator resolves the Taskwarrior default store and pins `TASKS_APP_DATA` into the unit; pass `TASKS_ROOT`/`TASKS_APP_DATA` explicitly only for non-default homes. macOS renders launchd, Linux a `systemctl --user` unit; Windows is `print`-only (render a command to wrap with a supervisor). Override the label with `SERVICE_LABEL`.

### Fixing it during development

The watch config and `KeepAlive` interact in a way that bites:

- `--watch` only watches **`server.mjs` and `views/`** — *not* `../mcp/` and *not* `node_modules/`. Editing a tool in `../mcp/` or installing a dependency will **not** reload the service.
- Editing `server.mjs` triggers a reload. If it now imports something not yet installed, the watcher crashes into "Failed running… waiting for file changes" — and because the **node process is still alive** (just idle), `KeepAlive` does *not* relaunch it. The service looks healthy to launchd while port 1024 is dead. (Order matters: install deps *before* adding the import that uses them.)

So after any change in `../mcp/`, any dependency install, or a watcher crash, restart manually:

```bash
launchctl kickstart -k gui/$(id -u)/com.galileo.current-tasks
tail -f launchd.err.log         # watch for a clean start / catch crashes
```

Reload the plist itself after editing it (port, env, watch paths):

```bash
launchctl bootout  gui/$(id -u) ~/Library/LaunchAgents/com.galileo.current-tasks.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.galileo.current-tasks.plist
```

## Spec ↔ implementation

The sibling `../html/` directory holds the design spec and prototype for this task manager (`task-ui-spec.html`, `prototype.html`). When changing task-rendering behaviour here, keep it consistent with that spec — see `../html/CLAUDE.md`.
