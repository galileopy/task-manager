# tasks-workspace

A local-first GTD task manager built on **Taskwarrior**. A pnpm workspace (ESM, Node ≥ 22,
no TypeScript, no bundler) that exposes one Taskwarrior store through three surfaces:

- a **web app** — a dashboard + GTD pages (inbox, next, waiting, someday, today, projects,
  weekly review…), served at `/`;
- an **MCP server** — the same task operations as tools, over stdio (`claude mcp`) and
  Streamable HTTP (`/mcp`);
- a set of **GTD skills** (the companion `gtd` Claude Code plugin — see below).

Taskwarrior is a **dependency we wrap**: the app points at its store and never stores its
own state inside it.

## Prerequisites

- **Taskwarrior 3.x** — `brew install task` · `apt install taskwarrior` · `dnf install task`
- **Node ≥ 22** and **pnpm**

## Quickstart

```bash
pnpm install
pnpm run setup            # provisions both data homes (see below); idempotent
pnpm dev              # runs the app on http://localhost:4173  (dashboard at /, MCP at /mcp)
```

`pnpm run setup` checks Taskwarrior is installed, installs the `.taskrc` **contract** the write
path needs (7 UDAs + urgency coefficients), and creates the app data dir with an empty
sidecar. It writes nothing that is already there, so it is safe to re-run.

To run it continuously instead of in a terminal, install it as a background service:

```bash
pnpm service install  # launchd (macOS) / systemd --user (Linux); serves http://localhost:1024
pnpm service status
pnpm service uninstall
```

Register the MCP with Claude Code (the stdio transport):

```bash
claude mcp add tasks -- node "$(pwd)/mcp/bin.mjs"
```

## The two data homes

The store and our own state are resolved independently (`mcp/config.mjs`), so neither is
tied to where the checkout sits on disk:

| Home | Default location | Holds | Override |
|------|------------------|-------|----------|
| **Taskwarrior store** (the dependency's data) | `~/.taskrc` + `~/.task` | tasks | `TASKS_ROOT` → `$XDG_DATA_HOME/tasks` → `$HOME`; `TASKRC` |
| **App data** (our state) | `~/.local/state/task-manager` | the GTD sidecar (contexts, settings, project metadata, event log) + logs | `TASKS_APP_DATA` → `$XDG_STATE_HOME/task-manager`; `SIDECAR_PATH` |

On the default install nothing needs to be set — the app resolves Taskwarrior's own default
store, so a bare `task` and the app read the same tasks. An install that predates the split
(sidecar inside `~/.task`) is migrated to the app data dir once, on first run.

Make the store a bare `task`'s machine default (writes `~/.taskrc`, opt-in, run once):

```bash
pnpm run setup:default
```

## The gtd plugin — a companion

The store is shared with the **`gtd` Claude Code plugin** (marketplace `galileo-sf/skills`,
plugin `gtd`). They are **two independently published artifacts**: either can be installed
first, and neither requires the other.

- **This app** owns the `.taskrc` contract it writes and ranks by (the UDAs + urgency
  coefficients). `pnpm run setup` installs it, and defers to a store the plugin already configured.
- **The plugin** owns the GTD reports, contexts, aliases, theme, and the `/gtd:*` skills.
  Install it and run **`/gtd:init`** to set up its half.

Both read and write the same tasks; the app's write routes, its MCP tools, and the plugin's
skills are three inputs to one source of truth.

## Commands

```bash
pnpm dev        # app in watch mode (http://localhost:4173)
pnpm start      # app once
pnpm mcp        # stdio MCP server
pnpm run setup      # install the Taskwarrior contract + provision app data (idempotent)
pnpm service …  # print | install | status | uninstall the background service
pnpm test       # service tests (node --test) — both transports, disposable store
pnpm test:e2e   # Playwright E2E — real app on a disposable store
```

## Testing

Two suites, both against a **disposable** store that can never touch the real one:

- **Service tests** (`pnpm test`) — `node --test` over `server/service-test/**`, exercising
  the REST routes *and* the MCP tools against a scratch store (this is how transport parity
  is enforced). Requires `NODE_ENV=test`, set by the harness.
- **E2E** (`pnpm test:e2e`) — Playwright drives the real app on a fresh store, asserting each
  write twice (UI outcome and store outcome). See `e2e/README.md`.

## Where to look

- Architecture, the store/app-data model, the implementation loop → **`CLAUDE.md`**
- The service, dashboard data/write pipeline, launchd lifecycle → **`server/CLAUDE.md`**
- The MCP tools + registration → **`mcp/tools/`**, **`mcp/server.mjs`**
