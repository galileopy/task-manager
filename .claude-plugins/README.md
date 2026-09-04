# Bundled Claude Code marketplace

The `task` plugin, copied in from `galileopy/skills` at release (`plugins/task/`), so an
npm or brew install of `@galileopy/task-manager` carries its skills. Register it with:

```bash
claude plugin marketplace add "$(npm root -g)/@galileopy/task-manager/.claude-plugins"
claude plugin install task@task-manager
```

The marketplace copy (`galileopy-skills`) is the same plugin published on its own; install
one or the other, not both.
