# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

`tasks-workspace` — a **pnpm workspace** (private, ESM throughout, Node ≥ 22) implementing a
local-first GTD task manager on top of **Taskwarrior**. One Taskwarrior data store (via
`TASKRC` = `<tasks-repo>/.taskrc`) backs a local web app, an MCP server, and a set of
GTD skills. No TypeScript, no bundler. Two test suites (both run against a **disposable**
store, never the real one): `node --test` **service tests** and a **Playwright** E2E suite —
see Commands and Testing below.

The app runs continuously as a launchd service on **`http://localhost:1024`** (dashboard at
`/`, MCP at `/mcp`). See `server/CLAUDE.md` for the service, its render/data pipeline, and
launchd lifecycle.

## Packages

| Dir | Package | Role |
|-----|---------|------|
| `server/` | `@tasks/server` | Express app. Hosts the static SPA (`GET /` → `app/dashboard.html`), the `GET /api/v1/dashboard` view model, the task **write** routes (`POST /tasks…`), the GTD REST API (`server/gtd/api.mjs`, `/api/v1/*` PATCH etc.), and mounts the MCP at `/mcp` via `registerMcp`. **Has its own `CLAUDE.md`**. |
| `app/` | `@tasks/app` | The static frontend, **written in Elm**. Sources live in `app/src/` (one module per page + shared `Api`/`Ui`/`Dates`/`TaskList`); each page compiles to a committed `app/<page>-elm.js` mounted by its `app/<page>.html` (`Elm.<Module>.init({node, flags})`). Multi-page (dashboard, inbox, waiting, someday, today, project(s), ready, tickler, weekly-review, settings, capture); `base.js` keeps only the page shell (nav, theme, command palette). CSS is built by the Tailwind CLI from `tailwind.src.css` (which `@source`-scans the `.elm` sources) into the committed `app.css` (`pnpm --filter @tasks/app css` / `css:build`) — edit `tailwind.src.css`, never `app.css`. Served by `@tasks/server`. Compile: `ELM=$(find ../node_modules/.pnpm/elm* -name elm -type f -path '*bin*' | head -1); "$ELM" make src/<Module>.elm --optimize --output=<page>-elm.js` from `app/` (npx does not work). |
| `mcp/` | `@tasks/mcp` | The Taskwarrior MCP core. `services/TaskService.mjs` is the single wrapper around the `task` CLI (async `execFile`; the `rc:$TASKRC`, `rc.json.array=on`, `rc.confirmation=off` flags + JSON parsing live here). `tools/` are the MCP tools; `server.mjs`/`registerMcp` mount them; `bin.mjs` is the standalone stdio MCP (`claude mcp` server `tasks`); `setup.mjs` installs the required UDAs. |
| `shared/` | `@tasks/shared` | Cross-package constants — `vocab.js` exports `TAG`, `TW_STATUS`/`STATUS` (the GTD tag + status vocabulary). Imported by both server and app (`@tasks/shared/vocab`). |
| `orchestrator/` | — | **Design-stage only** (`DESIGN.md`, no code yet): a queue-driven system for dispatching coding work to autonomous Claude workers in tmux panes via the `tasks` MCP. Read `DESIGN.md` before assuming anything here is implemented. |

## How the pieces connect

- **One Taskwarrior store, one service wrapper.** Every surface goes through `@tasks/mcp`'s
  `TaskService` — the web app's read/write routes, the MCP tools, and the stdio MCP all
  invoke the `task` binary the same way. `@tasks/server` constructs exactly one instance and
  shares it: a read-only view (`tasks.readOnly()`) for the dashboard read path, the full
  instance for write routes and `registerMcp`.
- **The SPA is static; the server computes the model.** `GET /` serves `app/dashboard.html`;
  the browser hydrates it from `GET /api/v1/dashboard` and re-renders after each write. The
  dashboard is a single filterable list (state chip + project filter + sort, persisted in the
  querystring). Details in `server/CLAUDE.md`.
- **Vocabulary is shared, not duplicated.** GTD tags/statuses come from `@tasks/shared/vocab`;
  don't re-declare them per package.
- **State Taskwarrior can't model lives in a JSON sidecar.** `server/gtd/sidecar.mjs` (the
  `Sidecar` class) persists managed contexts, settings thresholds, per-project metadata
  (outcome/status/review cadence), and an append-only event log — atomically (temp-write +
  rename) under an in-process async lock so concurrent `/api/v1` writes can't tear a
  read-modify-write. It's the second store behind the GTD REST API (`server/gtd/api.mjs`),
  distinct from the `task` store `TaskService` owns.
- **Transport parity — every MCP tool has a matching REST endpoint.** The two transports
  (`@tasks/mcp` tools and `@tasks/server`'s `/api/v1/*` routes) expose the *same* capability
  set. When adding or changing a capability, put the logic in the shared `TaskService`
  (`mcp/services/TaskService.mjs`) **first**, then expose it on **both** transports — an MCP
  tool in `mcp/tools/` and a REST route in `server/`. Never implement behaviour in one
  transport that the other can't reach; the service is the single source of truth, the
  transports are thin exposure layers over it.

## Commands (run from this workspace root)

```bash
pnpm dev      # @tasks/server in watch mode (node --watch server.mjs)
pnpm start    # @tasks/server once
pnpm mcp      # @tasks/mcp stdio server
pnpm setup    # @tasks/mcp — install the required Taskwarrior UDAs (idempotent)
pnpm test     # @tasks/server service tests (node --test, NODE_ENV=test enforced)
pnpm test:e2e # Playwright E2E suite (real app on a disposable store, :4199) — see e2e/README.md
```

### Testing

Two suites, both isolated from the production store — a spec can never touch real tasks.

- **Service tests** (`pnpm test`, or `pnpm --filter @tasks/server test`) — `node --test` over
  `server/service-test/**/*.service-spec.mjs`. The harness (`test-store.mjs` builds a scratch
  `.taskrc` with the exact UDA snippet `pnpm setup` installs; `test-api-service.mjs`,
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
pnpm --filter @tasks/app css        # rebuild app.css from tailwind.src.css on change (--watch)
pnpm --filter @tasks/app css:build  # one-shot minified build of app.css
```

Edit `app/tailwind.src.css` (the source), never `app/app.css` (the built, committed output).

Normally you don't run these — the server is a launchd service (`server/CLAUDE.md`).

## Where to look

- Running the service, the dashboard data/write pipeline, launchd fixing → **`server/CLAUDE.md`**.
- The MCP tools + their registration → **`mcp/tools/`** and **`mcp/server.mjs`**.
- The (unbuilt) agent-orchestration contract → **`orchestrator/DESIGN.md`**.
- Design spec / prototype / shared CSS tokens for the task UI → **`../html/CLAUDE.md`**.
- Taskwarrior workflow, `claude-tasks`, review tracking → the repo-root **`../CLAUDE.md`**.
