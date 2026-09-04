# task-manager

A local-first GTD task manager built on **Taskwarrior**, published as `@galileopy/task-manager`
(ESM, Node ≥ 22, no TypeScript, no bundler). It exposes one Taskwarrior store through three surfaces:

- a **web app** — a dashboard + GTD pages (inbox, next, waiting, someday, today, projects,
  weekly review…), served at `/`;
- an **MCP server** — the same task operations as tools, over stdio (`claude mcp`) and
  Streamable HTTP (`/mcp`);
- a set of **GTD skills** (the `task` Claude Code plugin, bundled and also on the marketplace — see below).

Taskwarrior is a **dependency we wrap**: the app points at its store and never stores its
own state inside it.

**Supported by [Sensorfact](https://sensorfact.nl).** This is a personal project, published
by its author, built on company time with Sensorfact's support.

## Install

Two front doors, neither needs a clone. Both need **Taskwarrior** (2.6 or 3.x — CI runs the suite against both); `setup` detects a
missing binary and offers to run your package manager's install (`brew install task`,
`apt-get install taskwarrior`, `dnf install task`).

**Homebrew** (macOS and Linux; pulls Node and Taskwarrior in as dependencies):

```bash
brew install galileopy/tap/task-manager
task-manager setup                  # provisions both data homes (see below); idempotent
brew services start task-manager    # dashboard + MCP on http://localhost:1024
```

**npm** (any platform with Node ≥ 22):

```bash
npm install -g @galileopy/task-manager
task-manager setup                  # add --install-taskwarrior to consent to the install up front
task-manager service install        # launchd (macOS) / systemd --user (Linux) unit on PORT=1024
```

`npx @galileopy/task-manager setup` works for a one-off, but install globally before
`service install`: the unit points at the installed files, and npm prunes its npx cache.

Register the MCP with Claude Code (`--scope user` makes it available in every project):

```bash
claude mcp add --scope user tasks -- task-manager mcp
```

`task-manager <command>` is the published spelling of the `pnpm …` scripts below;
`task-manager --help` lists them. Releasing: bump `version` in `package.json`, tag `vX.Y.Z`,
push the tag — `.github/workflows/release.yml` publishes to npm; then
`packaging/homebrew/update.sh` refreshes the formula in the tap.

## Develop from a checkout

- **Taskwarrior 2.6 or 3.x** — `brew install task` · `apt install taskwarrior` · `dnf install task`
- **Node ≥ 22** and **pnpm**

```bash
pnpm install
pnpm run setup            # provisions both data homes (see below); idempotent
pnpm dev              # runs the app on http://localhost:4173  (dashboard at /, MCP at /mcp)
```

Run in the foreground it defaults to port **4173** (`PORT` overrides); the background
service below sets `PORT=1024`, so the two modes never collide.

`pnpm run setup` checks Taskwarrior is installed, installs the `.taskrc` **contract** the write
path needs (7 UDAs + urgency coefficients), and creates the app data dir with an empty
sidecar. It writes nothing that is already there, so it is safe to re-run.

If something's off, run `pnpm doctor` — it reports Node, Taskwarrior, which store resolved,
the contract, the app data dir, the background service and whether the server answers, in one
pass. It exits non-zero only on a real fault; a service that isn't installed and a server
that isn't running are reported as legitimate states.

To run it continuously instead of in a terminal, install it as a background service:

```bash
pnpm service print    # render the unit to stdout, writes nothing — check it before installing
pnpm service install  # launchd (macOS) / systemd --user (Linux); sets PORT=1024, so http://localhost:1024
pnpm service status
pnpm service uninstall
```

The unit bakes in the environment it was rendered from. On the default store nothing is
needed. A non-default store must be passed inline — `TASKS_ROOT=/path/to/store pnpm service
install` (add `TASKS_APP_DATA=…` if that is non-default too) — since a plain shell exports
neither, and the unit would otherwise pin Taskwarrior's own defaults (`~/.taskrc` +
`~/.task`). Changing either later means reinstalling.

From a checkout, register the MCP against the checkout's own entrypoint instead of the
installed `task-manager mcp`:

```bash
claude mcp add --scope user tasks -- node "$(pwd)/mcp/bin.mjs"
```

Or over Streamable HTTP, against the running app (the service on 1024, or `pnpm dev` on 4173):

```bash
claude mcp add --scope user --transport http tasks http://localhost:1024/mcp
```

Stdio spawns its own process per session and needs no server running; HTTP shares the
instance already serving the dashboard, and fails when nothing is listening.

To unregister:

```bash
claude mcp remove tasks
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

## The `task` plugin — the skills half

The store is shared with the **`task` Claude Code plugin**: seven skills — `/task:capture`,
`/task:check`, `/task:clarify`, `/task:engage`, `/task:review`, `/task:import`, `/task:setup`.
This repo is its only home: it lives under `.claude-plugins/` (marketplace `task-manager`),
ships inside the package, and is versioned independently of the app. Register it from the
installed package:

```bash
# Homebrew install:
claude plugin marketplace add "$(brew --prefix)/lib/node_modules/@galileopy/task-manager/.claude-plugins"
# npm install:
claude plugin marketplace add "$(npm root -g)/@galileopy/task-manager/.claude-plugins"
claude plugin install task@task-manager
```

- **This app** owns the `.taskrc` contract it writes and ranks by (the UDAs + urgency
  coefficients). `task-manager setup` installs it.
- **The plugin** owns the reports, contexts, aliases and theme; its `/task:setup` installs
  the **same** contract block. Either one is sufficient, each recognises the other's, and
  neither writes a second block.
- The skills run plain `task`, so they read whatever Taskwarrior's own defaults point at
  (`~/.taskrc`, or `TASKRC`/`TASKDATA`). The app does the same unless `TASK_BIN` or
  `TASKS_ROOT` redirects it; `task-manager doctor` reports what each side resolves to.

Both read and write the same tasks; the app's write routes, its MCP tools, and the plugin's
skills are three inputs to one source of truth.

## Commands

```bash
pnpm dev        # app in watch mode (http://localhost:4173; PORT overrides)
pnpm start      # app once (same default port)
pnpm mcp        # stdio MCP server
pnpm run setup      # install the Taskwarrior contract + provision app data (idempotent)
pnpm run teardown   # remove what setup wrote (see Uninstall; --dry-run to preview)
pnpm doctor     # one health report: node, Taskwarrior, store, contract, app data, service, liveness
pnpm service …  # print | install | status | uninstall the background service (PORT=1024)
pnpm test       # service tests (node --test) — both transports, disposable store
pnpm test:e2e   # Playwright E2E — real app on a disposable store
pnpm run check:artifacts  # the committed frontend build artifacts match their sources
```

Installed from npm or brew, the same commands are `task-manager setup|teardown|service|start|mcp|doctor`.

## Uninstall

Nothing here deletes data. Teardown removes only the two marker-delimited config blocks
setup appended, and only when *we* wrote them — a contract block installed by the `task`
plugin is left alone and reported, since removing it would break the plugin. Each file is
backed up before it is written.

```bash
pnpm service uninstall     # stop and remove the background service unit
pnpm run teardown --dry-run   # preview; read-only
pnpm run teardown          # remove the .taskrc contract block + the ~/.taskrc default entrypoint
claude mcp remove tasks    # drop the stdio MCP registration
```

Then, by hand, if you mean to:

```bash
rm -rf ~/.local/state/task-manager   # our app data: sidecar DB + logs (path from `pnpm doctor`)
rm -rf ~/.task ~/.taskrc             # the Taskwarrior store — Taskwarrior's, not ours; it holds your tasks
```

`pnpm run teardown` prints both lines with your resolved paths already filled in.

## Testing

Two suites, both against a **disposable** store that can never touch the real one:

- **Service tests** (`pnpm test`) — `node --test` over `server/service-test/**`, exercising
  the REST routes *and* the MCP tools against a scratch store (this is how transport parity
  is enforced). Requires `NODE_ENV=test`, set by the harness.
- **E2E** (`pnpm test:e2e`) — Playwright drives the real app on a fresh store, asserting each
  write twice (UI outcome and store outcome). See `e2e/README.md`.

The frontend's `app/*-elm.js` and `app/app.css` are **committed build artifacts**, so editing
`app/src/*.elm` or `app/tailwind.src.css` without rebuilding ships a stale page silently.
`pnpm run check:artifacts` rebuilds every page and the CSS to a temp dir and byte-compares
(a few seconds, off elm's cache); `pnpm --filter @task-manager/app build` regenerates them.
It is deliberately *not* part of `pnpm test` — that suite is the store-backed service tests,
and a frontend build check has no business failing it.

## Where to look

- Architecture, the store/app-data model, the implementation loop → **`CLAUDE.md`**
- The service, dashboard data/write pipeline, launchd lifecycle → **`server/CLAUDE.md`**
- The MCP tools + registration → **`mcp/tools/`**, **`mcp/server.mjs`**
- A throwaway Monomer/Haskell spike on the app shell — unbuilt, its own toolchain → **`app-hs/README.md`**

## License

Copyright (c) 2026 Galileo Sanchez. AGPL-3.0-only. Run it, change it, host it — a hosted copy with changes must offer its
source to its users. See `LICENSE`.

---

If you're into building things like this, Sensorfact is hiring — have a look at the
[open positions](https://www.sensorfact.nl/werken-bij/).
