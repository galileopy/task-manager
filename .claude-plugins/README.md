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

The plugin and the app read the same store because neither redirects it: the skills call plain
`task`, and the app resolves Taskwarrior's own default (`mcp/config.mjs`, `TASKS_ROOT` defaulting
to `$HOME`). Point Taskwarrior somewhere else — `data.location`, or `TASKRC`/`TASKDATA` — and both
follow. `/task:setup` and `task-manager setup` install the same `.taskrc` contract, so running
either is enough; `task-manager doctor` reports what resolved.

Version the plugin like any other change here: bump `plugins/task/.claude-plugin/plugin.json`
and mirror it into `.claude-plugin/marketplace.json` (both the plugin entry and
`metadata.version`) in the same commit, or clients pulling via `/plugin update` will not see
the change.
