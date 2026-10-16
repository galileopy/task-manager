# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

`tasks-workspace` — a **pnpm workspace** (private, ESM throughout, Node ≥ 22) implementing a
local-first GTD task manager on top of **Taskwarrior**. One Taskwarrior data store — on the
default install Taskwarrior's own (`~/.taskrc` + `~/.task`) — backs a local web app, an MCP
server, and a set of GTD skills; our own state (the sidecar) lives separately in an app data
dir (`~/.local/state/task-manager`), never inside Taskwarrior's data dir. No TypeScript, no bundler. Two test suites (both run against a **disposable**
store, never the real one): `node --test` **service tests** and a **Playwright** E2E suite —
see Commands and Testing below.

The app runs continuously as a launchd service on **`http://localhost:1024`** (dashboard at
`/`, MCP at `/mcp`) — the unit sets `PORT=1024`; run by hand (`pnpm dev`/`pnpm start`) it
defaults to `4173`. See `server/CLAUDE.md` for the service, its render/data pipeline, and
launchd lifecycle.

**We are a layer around Taskwarrior — not a replacement for it, and not a distributor of
it.** Decided 2026-08-06, and it settles two questions that keep coming back:

- **We don't reimplement the store.** Taskwarrior 3.x keeps its data in SQLite via
  TaskChampion, but TaskChampion is only storage, sync and undo — the CLI above it owns
  the taskrc, the filter grammar, urgency, recurrence generation, virtual tags and
  contexts. Going at the FFI (or the SQLite) buys storage and leaves every one of those
  semantics to rewrite, so every read and write goes through the `task` binary.
- **We don't ship the binary.** Taskwarrior is a **required dependency** the user
  installs; bundling it was rejected on ownership, not feasibility (the binary is a
  single self-contained MIT-licensed Mach-O and would bundle fine) — shipping it makes us
  responsible for its upgrades and for pinning versions against the store's version
  table, which is a distributor's job. So "not installed" is an ordinary setup state we
  explain: `pnpm run setup` and the server's boot guard both refuse with the same install
  line rather than failing later on a `spawn task ENOENT`.
- **We publish, we don't bundle — and each user runs their own instance.** Decided
  2026-09-04, superseding the 2026-08-07 "share source, not a bundle" scope. The
  runnable path (install Taskwarrior, `pnpm run setup`, `pnpm service install`) stays,
  but a recipient should not have to clone: the workspace is published as one npm
  package, **`@galileopy/task-manager`**, whose `task-manager` bin runs setup and
  the service install, so `npx @galileopy/task-manager setup` is the whole install
  on any platform with Node ≥ 22. A **Homebrew tap** (`galileopy/homebrew-tap`,
  formula `task-manager`, `depends_on "node"` + `depends_on "task"`, service block
  for the launchd unit) is the macOS/Linux front door that also pulls Taskwarrior in.
  A GitHub Actions job publishes to npm on a `v*` tag. What is still *not* ours:
  the Taskwarrior binary — `setup` detects it missing and offers the platform
  package manager's install (`brew install task` / `apt install taskwarrior`),
  which is a dependency, not a bundle. Rejected on the way: apt (`.deb` needs a
  signed repo and Node 22 is not in stable Debian/Ubuntu), Flatpak (its sandbox
  cuts the app off from the user's own `~/.task` and `task` binary, forcing the
  bundle we refuse), and Electron (150 MB runtime to wrap a page the launchd
  service already serves; a menubar shell over `localhost:1024` is the cheaper
  desktop story if one is ever wanted). Access control is unchanged: the server
  listens on loopback with no auth (`037deeb`; the rationale lives in
  `server/CLAUDE.md`), and one user runs one local instance — so there is no
  multi-user auth/port story to build unless `HOST` is ever widened, at which
  point auth stops being optional. The work is the six `+publish` tasks under
  `project:tasks-app`, `[1/6]`…`[6/6]`.

## Packages

The **root `package.json` is the published package** (`@galileopy/task-manager`, bin
`task-manager` in `bin/task-manager.mjs`, which maps each subcommand onto the scripts
below). The four inner packages are the pnpm workspace's *development* units — scripts and
names only. Cross-package imports are **relative paths** (`../mcp/services/TaskService.mjs`,
`../shared/vocab.js`), never `@task-manager/*` specifiers, and the runtime dependencies live
in the root manifest: that is what makes the npm tarball self-contained (`files` allowlist
+ `!` exclusions there; `npm pack --dry-run` shows the 80 files that ship). The package
names in this table are the workspace's, for `pnpm --filter`.

| Dir | Package | Role |
|-----|---------|------|
| `server/` | `@task-manager/server` | Express app. Hosts the static SPA (`GET /` → `app/dashboard.html`), the `GET /api/v1/dashboard` and `GET /api/v1/done` view models, the task **write** routes (`POST /tasks…`), the GTD REST API (`server/gtd/api.mjs`, `/api/v1/*` PATCH etc.), and mounts the MCP at `/mcp` via `registerMcp`. **Has its own `CLAUDE.md`**. |
| `app/` | `@task-manager/app` | The static frontend, **written in Elm**. Sources live in `app/src/` (one module per page + shared `Api`/`Ui`/`Dates`/`Catalog`/`CatalogTable`/`ProjectTable`/`BucketPage` — `Catalog` is the pure catalog-table half every list page and the Done page share (row shape, filters, sorters, row cells); `CatalogTable` adds the writable half (row actions, popover menu, inline note/tickler/blocker forms, the copy-id port, the filter toolbar) and is embedded by the dashboard, Today, Ready, Someday, Tickler, Waiting, Reference, Project detail, the Card page and the Weekly review's three aging lists — a reference row's title links to its Card page, and a closed row (a card's done chain step) renders struck through with no actions; `ProjectTable` is its **sibling** for project rows (a project is not a `Catalog.Task`) — same visual language, no state of its own, every row action supplied by the host — rendering the Projects page's tree grid (`gridView`: sortable headers, a host-picked column set, subprojects nested under their parent, a one-click archive icon and a ⋯ menu) and the Weekly review's stuck/overdue panels (`tableView`, "Mark reviewed"); `BucketPage` is the program factory the four single-bucket pages share. The pre-catalog card list `TaskList.elm` is gone); each page compiles to a committed `app/<page>-elm.js` mounted by its `app/<page>.html` (`Elm.<Module>.init({node, flags})`). Multi-page (dashboard, done, inbox, waiting, someday, reference, card, today, project(s), new-project, ready, tickler, weekly-review, settings, capture); `base.js` keeps only the page shell (nav, theme, command palette). CSS is built by the Tailwind CLI from `tailwind.src.css` (which `@source`-scans the `.elm` sources) into the committed `app.css` (`pnpm --filter @task-manager/app css` / `css:build`) — edit `tailwind.src.css`, never `app.css`. Served by `@task-manager/server`. Compile one page: `ELM=$(find ../node_modules/.pnpm/elm* -name elm -type f -path '*bin*' | head -1); "$ELM" make src/<Module>.elm --optimize --output=<page>-elm.js` from `app/` (npx does not work); all pages + the CSS: `pnpm --filter @task-manager/app build` (`app/build.mjs`, which reads the page→module map out of each `<page>.html`'s `Elm.<Module>.init`). Both artifacts are **committed**, so a source edit without a rebuild ships a stale page — `pnpm run check:artifacts` (`app/check-fresh.mjs`) catches it. |
| `mcp/` | `@task-manager/mcp` | The Taskwarrior MCP core. `config.mjs` (`@task-manager/mcp/config`) resolves **two data homes** — the Taskwarrior store (`TASKS_ROOT` → `$XDG_DATA_HOME/tasks` → `$HOME`, the last giving Taskwarrior's own defaults `~/.taskrc` + `~/.task`) and our own app data dir (`TASKS_APP_DATA` → `$XDG_STATE_HOME/task-manager` → `~/.local/state/task-manager`, holding the sidecar + logs — our state, never inside `~/.task`); `resolveStore` is a pure function of the env it is handed, and `assertStoreReady` refuses a root that holds no store. `services/TaskService.mjs` is the single wrapper around the `task` CLI (async `execFile`; the `rc:$TASKRC`, `rc.json.array=on`, `rc.confirmation=off` flags + JSON parsing live here). `tools/` are the MCP tools; `server.mjs`/`registerMcp` mount them; `bin.mjs` is the standalone stdio MCP (`claude mcp` server `tasks`); `contract.mjs` (`@task-manager/mcp/contract`) defines the versioned `.taskrc` contract and reads a store's status against it, from the single spelling in `taskrc.contract-snippet`; `setup.mjs` installs that contract (idempotent, defers to a store the task plugin already configured) and, with `--default`, makes the store the machine default (`~/.taskrc`) so a bare `task` resolves to it. |
| `shared/` | `@task-manager/shared` | Cross-package constants — `vocab.js` exports `TAG`, `TW_STATUS`/`STATUS` (the GTD tag + status vocabulary). Imported by the server (relative path) and served to the browser at `/shared/vocab.js`. |
| `app-hs/` | — | **Spike, not a surface** (`README.md`, `setup.sh`, `cabal.project`): a Monomer/Haskell reproduction of the app shell (collapsible rail + theme toggle only — no HTTP, no task data), asking whether Monomer could carry a desktop client. Its own GHC/SDL2 toolchain, and the Haskell has never been compiled. Read `app-hs/README.md` first; the work is tracked under `project:tasks-app.haskell`. |
| `orchestrator/` | — | **Design-stage only** (`DESIGN.md`, no code yet): a queue-driven system for dispatching coding work to autonomous Claude workers in tmux panes via the `tasks` MCP. Read `DESIGN.md` before assuming anything here is implemented. |

## How the pieces connect

- **One Taskwarrior store, one service wrapper.** Every surface goes through `@task-manager/mcp`'s
  `TaskService` — the web app's read/write routes, the MCP tools, and the stdio MCP all
  invoke the `task` binary the same way. `@task-manager/server` constructs exactly one instance and
  shares it: a read-only view (`tasks.readOnly()`) for the dashboard read path, the full
  instance for write routes and `registerMcp`.
- **The SPA is static; the server computes the model.** `GET /` serves `app/dashboard.html`;
  the browser hydrates it from `GET /api/v1/dashboard` and re-renders after each write. The
  dashboard is a single filterable list (state chip + project filter + sort, persisted in the
  querystring). Details in `server/CLAUDE.md`.
- **Vocabulary is shared, not duplicated.** GTD tags/statuses come from `@task-manager/shared/vocab`;
  don't re-declare them per package.
- **User text reaches the CLI after `--`.** Taskwarrior lexes an argument shaped
  `project:x` as an attribute *even when it is the whole argument and plainly meant
  as text* — it applies the attribute and drops the word, with no error. Passing the
  text as a single `execFile` argv element does **not** prevent this; only the
  `END_OF_OPTIONS` (`--`) separator does. So every free-text position (`add`'s
  description, `annotate`/`denotate`'s note) puts real attribute args first, then
  `--`, then the text. `modify`'s `key:value` args must stay *before* it — they need
  parsing. `text-parsing.service-spec.mjs` pins this.
- **Paths to *data* are configured; paths to *code* are relative.** Assets that ship
  with the checkout (`app/`, `shared/`) resolve from the module's own location. Anything
  locating either data home — the Taskwarrior taskrc/data dir, or our app data dir's
  sidecar/logs — goes through `@task-manager/mcp/config`'s `resolveStore(process.env)`. No
  module derives a data root from its position on disk; that coupling is what made moving
  or cloning the repo silently repoint the store. Optional `WORKBENCH_DIR` mounts the Task
  Workbench's assets under `/assets` when set, and simply does not exist when unset.
- **State Taskwarrior can't model lives in a SQLite sidecar — in *our* data dir, not the
  store's.** `server/gtd/sidecar.mjs` (the `Sidecar` class) persists managed contexts,
  settings thresholds, per-project metadata (outcome/status/review cadence), and an
  append-only event log in a SQLite DB (`node:sqlite`, built into Node ≥ 22 — no
  dependency). It exposes **typed ops** (`appendEvent`/`getEvents`, `getSettings`/
  `setSettings`, contexts + projects CRUD), not a whole-document `read()`/`mutate()`: each
  op is a single synchronous burst of statements after one awaited open, wrapped in a
  transaction, so a `/api/v1` write can't interleave a read-modify-write and no external
  lock is needed. It replaced a JSON document rewritten whole on every write — the event
  log is why that stopped scaling (every dashboard action appends, so each write
  re-serialized the whole growing array, O(n) and a tearing risk); an append is now one
  indexed INSERT and a lookup an indexed query. It lives in the app data dir
  (`<appdata>/gtd-sidecar.db`), because it is *ours*, not Taskwarrior's. On first open the
  Sidecar seeds the DB once from a JSON source — the new-home `gtd-sidecar.json` first,
  then the pre-split `legacySidecarPath` (`<root>/.task/gtd-sidecar.json`) — recording the
  import in a `meta` row so it never re-seeds. It's the second store behind the GTD REST
  API (`server/gtd/api.mjs`), distinct from the `task` store `TaskService` owns.
- **The Taskwarrior config is a versioned contract, and we own what we use.** The store
  is shared with the **`task` Claude Code plugin** (skills
  `/task:capture|check|clarify|engage|review|import|setup`), whose **only home is this
  repo**: `.claude-plugins/plugins/task/`, served by the bundled marketplace
  `.claude-plugins/.claude-plugin/marketplace.json` (name `task-manager`) and shipped in
  the npm tarball. The plugin (`plugin.json`, mirrored into the marketplace entry) and the
  package (`package.json`) version independently — do not sync them. App and plugin are
  independently installable, either first, neither requiring the other. **Neither side redirects the
  store:** the plugin's skills run plain `task`, and the app resolves Taskwarrior's own
  default (`mcp/config.mjs`, `TASKS_ROOT` defaulting to `$HOME`), so pointing Taskwarrior
  elsewhere (`data.location`, `TASKRC`/`TASKDATA`) moves both. `TASK_BIN` moves only the
  app, and `task-manager doctor` warns when that splits them. `mcp/taskrc.contract-snippet` is our half, spelled once:
  the nine UDAs `TaskService.modify()` / the PATCH path / `TaskService.move()` write, and the urgency
  coefficients `TaskService.list()` and the dashboard rank by. The plugin's reports,
  contexts, aliases and theme are **not** ours — only its skills read them.
  - The block is delimited (`# === gtd-taskrc-contract ===`) and carries
    `# contract-version=N`. `mcp/contract.mjs` **parses** the snippet for the required
    key list, so adding a line to the snippet extends the contract and no second list
    can go stale. Never re-spell those keys elsewhere.
  - **The flow stages are the user's; the contract only defaults them.** A key under a
    `# user-tunable` comment (the stage list `uda.flowstage.values` and each
    `flowstage.<stage>.waitingon` blocker) must be set but may hold any value, so a
    user's override after the block is not a mismatch. `TaskService.flowConfig()`
    reads the effective stages off `_show` on every call and both transports answer
    with it; no module keeps a stage list of its own, and the last stage is the one
    that completes a task.
  - `TaskService.contractStatus()` reads the effective config (`task _show`) plus the
    raw taskrc, and answers *is it satisfied, what's missing, who configured it, which
    version*. Exposed on both transports (`store_contract`, `GET /api/v1/contract`), and
    it is what `pnpm run setup` itself uses to decide whether to write.
  - **The tag vocabulary is the part neither side can enforce.** `in`/`next`/`waiting`/
    `someday`/`tick`/`legacy` are shared by `shared/vocab.js` (`TAG`), the server's
    bucket partition, and the plugin's report filters. Nothing checks agreement — a
    rename silently mis-buckets instead of erroring, so it is a breaking change. Compat
    rules are written into the snippet's header; keep them there, not scattered.
  - **Both install orders are clean, and the marker is what makes them so.** The
    plugin's own snippet wraps the same keys in the same
    `# === gtd-taskrc-contract ===` / `# contract-version=` markers, and `/task:setup`
    greps for them before appending: seeing the app's block, it splices the
    contract-wrapped portion out and installs only what is *its* — reports, contexts,
    settings, theme, aliases. So *plugin-then-app* and *app-then-plugin* both end with
    exactly one contract block. The dependency runs both ways: if the app's
    `contract-version` moves past 5, the plugin's `scripts/taskrc-snippet` needs the same
    bump — same repo now, same commit.

- **We own the operations, so we don't brand them.** Every MCP tool is `verb_noun`
  (`add_task`, `capture_task`, `clarify_task`, `list_tickler`, `set_tickler`) and every
  REST route lives under the noun's tree (`POST /api/v1/tasks/capture`,
  `POST /api/v1/tasks/:id/tickler`). No `gtd_` prefix and no `/gtd/*` path: GTD is the
  workflow these operations serve, not a vendor we namespace under — and the **task
  plugin** is a separate artifact that reads the taskrc and the CLI, never our tool
  names, so it is unaffected by what we call them. Renaming one of these is a breaking
  change to a chat session's cached tool schema, not to the plugin.
- **Transport parity — every MCP tool has a matching REST endpoint.** The two transports
  (`@task-manager/mcp` tools and `@task-manager/server`'s `/api/v1/*` routes) expose the *same* capability
  set. When adding or changing a capability, put the logic in the shared `TaskService`
  (`mcp/services/TaskService.mjs`) **first**, then expose it on **both** transports — an MCP
  tool in `mcp/tools/` and a REST route in `server/`. Never implement behaviour in one
  transport that the other can't reach; the service is the single source of truth, the
  transports are thin exposure layers over it.

## Commands (run from this workspace root)

```bash
pnpm dev      # @task-manager/server in watch mode (node --watch server.mjs)
pnpm start    # @task-manager/server once
pnpm mcp      # @task-manager/mcp stdio server
pnpm run setup     # @task-manager/mcp — install the required Taskwarrior UDAs (idempotent)
pnpm run setup:default  # …and make this store the machine default (~/.taskrc)
pnpm test     # @task-manager/server service tests (node --test, NODE_ENV=test enforced)
pnpm test:e2e # Playwright E2E suite (real app on a disposable store, :4199) — see e2e/README.md
pnpm run check:artifacts  # committed app/*-elm.js + app/app.css match a fresh build of their sources
```

Every one of these but the test/check scripts has a published spelling: `task-manager
<setup|teardown|service|start|mcp|doctor>` (`bin/task-manager.mjs`). Releasing is bump →
`vX.Y.Z` tag → push; `.github/workflows/release.yml` publishes to npm and
`packaging/homebrew/update.sh` refreshes the tap formula (`packaging/homebrew/`).

**`run` is required on setup, and only on setup.** `setup` is a *built-in pnpm
command* (it configures pnpm's own home dir), and the builtin wins over a script of
the same name — so a bare `pnpm setup` silently ran pnpm's installer and never
touched this repo, printing "No changes to the environment were made". The root
script must also delegate with `run` (`pnpm --filter @task-manager/mcp run setup`);
without it the filtered call hits the builtin too and dies on `Unknown option:
'recursive'`. Both were broken, so the documented setup path did nothing by either
route. `dev`/`start`/`mcp`/`test` are unaffected — `test` and `start` are builtin
*aliases* for `run`, and the rest aren't pnpm commands at all.

### Testing

Two suites, both isolated from the production store — a spec can never touch real tasks.

- **Service tests** (`pnpm test`, or `pnpm --filter @task-manager/server test`) — `node --test` over
  `server/service-test/**/*.service-spec.mjs`, run through `server/service-test/run.mjs`.
  That wrapper exists for one reason: a spec whose `describe` callback **throws while
  the suite is built** (a missing import, a typo — anything outside an `it`) registers
  no tests, and `node --test` reports `# fail 0` and **exits 0**. The file drops out of
  coverage while the suite reads green — the one direction this signal must never fail
  in, given how much the loop below leans on "still green". Node does emit `not ok` for
  that suite in its TAP stream without counting it, so the wrapper runs the `spec` and
  `tap` reporters together, keeps `spec` on stdout unchanged, and fails the run naming
  any suite TAP marked `not ok` that Node let exit 0. The harness (`test-store.mjs` builds a scratch
  `.taskrc` with the exact UDA snippet `pnpm run setup` installs; `test-api-service.mjs`,
  `test-mcp-client.mjs`) exercises **both transports** — the REST routes and the MCP tools —
  against that disposable store, which is how transport parity is actually enforced.
  `service-test.config.mjs` **hard-fails unless `NODE_ENV=test`**, so a spec cannot run
  against dev/prod state. Run one file/test:
  ```bash
  NODE_ENV=test node --test server/service-test/dashboard.service-spec.mjs
  NODE_ENV=test node --test --test-name-pattern='someday' server/service-test/modify-task.service-spec.mjs
  ```
- **E2E** (`pnpm test:e2e`) — Playwright drives the real `createApp` on port `4199` against a
  fresh disposable store (single worker, serial, per-test `resetStore`), asserting each write
  twice (UI outcome **and** store outcome). Playwright boots its own server; don't start one by
  hand. Run one spec / test / repeat:
  ```bash
  pnpm exec playwright test --config e2e/playwright.config.mjs e2e/specs/today.spec.mjs
  pnpm exec playwright test --config e2e/playwright.config.mjs -g "Done completes"
  ```
  Full details in `e2e/README.md`.

The app's CSS is a committed Tailwind build artifact (run from this workspace root):

```bash
pnpm --filter @task-manager/app css        # rebuild app.css from tailwind.src.css on change (--watch)
pnpm --filter @task-manager/app css:build  # one-shot minified build of app.css
```

Edit `app/tailwind.src.css` (the source), never `app/app.css` (the built, committed output).

Because both `app/*-elm.js` and `app/app.css` are committed, freshness is checked by
rebuilding, not by trusting mtimes: `pnpm run check:artifacts` compiles every page and the
CSS into a temp dir with the workspace's own pinned elm / Tailwind CLI and byte-compares
against the committed files (~3s; elm's output is byte-stable for a given compiler). It is a
separate root script rather than part of `pnpm test`, which is the store-backed service
suite. `pnpm --filter @task-manager/app build` regenerates every artifact.

Normally you don't run these — the server is a launchd service (`server/CLAUDE.md`).

## Finding work on this repo

This repo's own backlog lives in the Taskwarrior store it manages, under the projects
`tasks-app` (the app: server, MCP, Elm frontend, packaging) and `tasks-app.haskell`
(the Monomer/Haskell desktop-client exploration). Read it through the `tasks` MCP —
the same store the app serves, so a task written from chat, the CLI, or the dashboard
is one item:

```
list_tasks { project: "tasks-app" }           # + "tasks-app.haskell" for the desktop spike
list_tasks { project: "tasks-app", tag: "next" }   # only what's actionable now
```

Read the **annotations**, not just the description — a task here carries its diagnosis
(`file:line`, why the symptom follows, what was already re-verified and when) and its
scope updates after partial merges. That's the input to step 1 of the implementation
loop below; don't re-derive it.

Pick by GTD tag: `+next` is actionable, `+someday` is not started work, `+in` is
unclarified capture. Rank within `+next` by urgency (`list_tasks` returns it sorted).
When you start one, `start_task`; when it's merged, `complete_task`; when the scope
shifts mid-work, `annotate_task` rather than rewriting the description.

New friction found while working here becomes a task under `project:tasks-app` in the
same session — that rule already applies to gaps in the MCP's own tool coverage (see
`mcp/server.mjs`), and it applies just as well to anything else you had to work around.

## The implementation loop

Every change here follows the same five steps, in order. **Step 4 is not optional** —
a change isn't finished when it works, it's finished when it works and has been cleaned.

1. **Validate the defect at its root before writing anything.** Name the
   `file:line` that causes it and say *why* it produces the reported symptom. A bug
   often turns out to be two defects compounding (e.g. a param stripped by
   validation, *plus* a permissive no-op path that made the loss silent) — fix
   both, or it recurs wearing a different symptom. Check whether the report's own
   diagnosis holds: "regression" frequently means "never existed".
2. **Write the failing tests first, and watch them fail for the diagnosed reason.**
   A test that fails for the wrong reason proves nothing. Assert on the real
   symptom (`tags` stayed `['in']`), not on an internal call. Cover **both
   transports** — that's what makes parity enforceable rather than aspirational.
3. **Implement service-first.** Behaviour goes into `TaskService`; the MCP tool and
   the REST route stay thin exposure layers over it. Never leave one transport able
   to do something the other can't. Where a transport had its own copy of the
   logic, delete it in favour of the service's.
4. **Run `/refactor:review` over the working diff and apply the findings.** Scope it
   to the diff (and what it directly implicates), not the whole file. In this repo:
   `code-style` is n/a (plain `.mjs` — no inline object *types* to name), and
   `*.service-spec.mjs` files route to `service-test` only. Re-run `pnpm test`
   after each cleaner — the refactor is structural, so the suite must stay green
   throughout.
5. **Verify live on `http://localhost:1024`.** Tests run against a disposable
   store, so they can't prove the surface the user actually hit. `--watch` does
   **not** cover `../mcp/`, so after editing anything there:
   `launchctl kickstart -k gui/$(id -u)/com.galileo.current-tasks`. Then exercise
   the real endpoint (JSON-RPC over `curl` — a session's cached MCP tool schema is
   stale until it reconnects, so a new param won't be callable from chat yet).

Two habits that fall out of step 4 and are worth applying up front:

- **Keep `execute` at one abstraction level** — arrange, delegate, present. Guards
  and arg-building belong in private methods below it, not inline beside a one-line
  delegation.
- **Never re-spell a schema in prose.** Derive an error message's accepted-param
  list from `inputSchema.shape` and the tool name from `this.name`, so the message
  can't go stale when a param is added.

## Where to look

- Running the service, the dashboard data/write pipeline, launchd fixing → **`server/CLAUDE.md`**.
- The MCP tools + their registration → **`mcp/tools/`** and **`mcp/server.mjs`**.
- The (unbuilt) agent-orchestration contract → **`orchestrator/DESIGN.md`**.
- Design spec / prototype / shared CSS tokens for the task UI → **`../html/CLAUDE.md`**.
- Taskwarrior workflow, review tracking → the repo-root **`../CLAUDE.md`**.
