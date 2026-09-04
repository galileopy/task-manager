# Bundled Claude Code marketplace

This directory is a Claude Code plugin marketplace shipped inside the package, so an npm or
brew install of `@galileopy/task-manager` carries the skills that drive the store the app
serves. It holds one plugin, `task` (`plugins/task/`) — **this repo is its only home**; it is
authored here, not mirrored from anywhere.

Register it:

```bash
claude plugin marketplace add "$(npm root -g)/@galileopy/task-manager/.claude-plugins"
claude plugin install task@task-manager
```

From a checkout, point at the checkout instead:

```bash
claude plugin marketplace add "$(pwd)/.claude-plugins"
claude plugin install task@task-manager
```

Seven skills — `/task:capture`, `/task:check`, `/task:clarify`, `/task:engage`, `/task:review`,
`/task:import`, `/task:setup` — documented in `plugins/task/README.md`, which also carries the
tag conventions and the Taskwarrior gotchas they guard against.

The plugin and the app deliberately resolve the store the same way:
`plugins/task/scripts/task-env.sh` mirrors the precedence in `mcp/config.mjs`
(`TASKS_ROOT` → `XDG_DATA_HOME` → `HOME`, with `TASKRC`/`TASKDATA` overriding), and
`/task:setup` and `task-manager setup` install the same `.taskrc` contract — running either is
enough. **Change one and change the other:** a precedence edit in `mcp/config.mjs` that
`task-env.sh` does not follow means a skill and the dashboard read different stores, which is
the failure this arrangement exists to prevent. `task-manager doctor` reports what both
resolved.

Version the plugin like any other change here: bump `plugins/task/.claude-plugin/plugin.json`
and mirror it into `.claude-plugin/marketplace.json` (both the plugin entry and
`metadata.version`) in the same commit, or clients pulling via `/plugin update` will not see
the change.
