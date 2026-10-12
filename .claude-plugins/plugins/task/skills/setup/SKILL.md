---
description: One-time install of the plugin's Taskwarrior config contract into the default store. Verifies Taskwarrior is present, backs up `~/.taskrc`, refuses to proceed when an existing config would be overwritten or when the store still holds un-clarified pre-GTD tasks (run /task:import first), then upgrades an older contract block in place, migrates values a contract version renamed, appends the contract and installs the optional scripts and shell aliases. Idempotent.
argument-hint: "[--reinstall]"
allowed-tools: ["Bash", "Read", "Edit", "Write", "AskUserQuestion"]
---

You are installing this plugin's configuration into Taskwarrior. The plugin uses the **plain `task` CLI against Taskwarrior's default store** — `~/.taskrc` plus the data dir that `.taskrc` names, `~/.task` unless configured otherwise. There is no wrapper command, no alias to create, and no data dir to choose: whatever `task` reads when the user types it is what every skill reads, and what the task-manager app and its MCP serve.

The plugin root is `${CLAUDE_PLUGIN_ROOT}`. Three source files:

- `${CLAUDE_PLUGIN_ROOT}/scripts/taskrc-snippet` — the config contract
- `${CLAUDE_PLUGIN_ROOT}/scripts/process-inbox` — installed onto `$PATH`
- `${CLAUDE_PLUGIN_ROOT}/scripts/aliases.sh` — optional shell conveniences

**This skill writes to two files the user owns: `~/.taskrc` and their shell rc.** Back up before touching the first, and stop rather than guess (steps 2 and 3). A store is someone's memory; a silently mangled `.taskrc` is worse than an install that refused.

---

## Step 0: prerequisites

```bash
command -v task && task --version
```

If Taskwarrior is missing, say so and give the install line for their platform — `brew install task` · `apt install taskwarrior` · `dnf install task` — then stop. Do not attempt an install without asking.

Then resolve which store `task` is actually reading, and show it to the user before writing anything:

```bash
task _show 2>/dev/null | grep -E '^data\.location' | head -2
echo "TASKRC=${TASKRC:-$HOME/.taskrc}"
```

`TASKRC`/`TASKDATA` in the environment are Taskwarrior's own variables; if they are set, that is the store, and it is the right one to install into. Use `${TASKRC:-$HOME/.taskrc}` as `$TASKRC` for the rest of this skill.

---

## Step 1: read what is already there

Three questions, in this order. Answer all three before writing anything.

```bash
# 1. Is there a config at all?
[ -f "$TASKRC" ] && echo "taskrc exists" || echo "no taskrc"

# 2. Is a contract already installed?
grep -c '# === GTD Configuration' "$TASKRC" 2>/dev/null
grep -c '# === gtd-taskrc-contract ===' "$TASKRC" 2>/dev/null

# 3. Does the store already hold tasks?
task rc.verbose=nothing +PENDING count 2>/dev/null
```

The second marker, `# === gtd-taskrc-contract ===`, is the **task-manager app's** block (`mcp/contract.mjs`, installed by `task-manager setup`). It declares the same UDAs and urgency coefficients this snippet does, because the app and this plugin share one store. Its presence is not a previous run of this skill.

---

## Step 2: the config gate — back up, and stop on a collision

When `$TASKRC` exists, snapshot it **before any write**:

```bash
cp "$TASKRC" "${TASKRC}.backup.$(date +%Y%m%d%H%M%S)"
```

Tell the user the backup path. Then check whether the existing config defines any name the contract installs:

```bash
task show report.in report.next report.waiting report.someday report.ready 2>&1 | grep -v 'No matches'
task show context 2>&1
task show uda 2>&1 | grep -E 'uda\.(context|energy|brainpower|estimate|waitingon|gtdnote)'
```

**If anything collides, stop.** Print the colliding keys with their current values, name the backup you just wrote, and explain the two ways forward — rename their definition to something else (the canonical case is a personal `report.next` becoming `report.today`), or accept this plugin's definitions in its place. Do not resolve it for them, and do not append a second definition of a key that already exists: Taskwarrior takes the last one, so a double definition is a config whose behaviour no longer matches what the file appears to say.

Re-running with `--reinstall`, once they have moved their own definitions out of the way, proceeds past this gate.

The one collision that is not a collision: the app's `# === gtd-taskrc-contract ===` block. It declares exactly the keys this snippet would, so treat it as already-satisfied rather than conflicting — see step 6.

---

## Step 3: the data gate — un-clarified tasks come first

If the store holds pending tasks, count the ones carrying none of the state tags:

```bash
task rc.verbose=nothing +PENDING count
task rc.verbose=nothing +PENDING -in -next -someday -waiting count
```

**If the second count is above zero, stop and send the user to `/task:import`.** Say how many tasks are un-clarified, and that `/task:import` walks them into the vocabulary per project, opt-in, without blanket-tagging anything. Then they re-run this skill.

Why this order: the contract installs reports that filter on the state tags (`report.next` is `status:pending limit:page (+next)`). Install it over a store whose tasks carry no state tags and the user's next `task` shows an empty list while their work is still sitting there — the most alarming possible first impression, and a wrong one.

`/task:import` needs no configuration of its own; it only applies plain tags, so running it before this skill is safe.

---

## Step 4: upgrade an older contract block

Whichever side installed it, this plugin's or the app's, the contract sits between the same `# === gtd-taskrc-contract ===` markers and carries a `# contract-version=N` line. Compare it with the snippet's:

```bash
INSTALLED=$(grep -m1 '^# contract-version=' "$TASKRC" 2>/dev/null | cut -d= -f2)
SHIPPED=$(grep -m1 '^# contract-version=' "${CLAUDE_PLUGIN_ROOT}/scripts/taskrc-snippet" | cut -d= -f2)
```

- **No block, or the same version** → nothing to upgrade. Go to step 5.
- **Installed is newer** → never touch it: a newer app or plugin wrote it. Tell the user to update this plugin, and go to step 5.
- **Installed is older** → swap the block's contents for the snippet's, in place, after the step-2 backup. Everything outside the markers stays as the user has it:

  ```bash
  NEW=$(mktemp)
  sed -n '/^# === gtd-taskrc-contract ===/,/^# === end gtd-taskrc-contract ===/p' \
    "${CLAUDE_PLUGIN_ROOT}/scripts/taskrc-snippet" > "$NEW"
  awk -v new="$NEW" '
    /^# === gtd-taskrc-contract ===/ { while ((getline l < new) > 0) print l; skip = 1; next }
    skip && /^# === end gtd-taskrc-contract ===/ { skip = 0; next }
    !skip
  ' "$TASKRC" > "$TASKRC.new" && mv "$TASKRC.new" "$TASKRC"
  rm -f "$NEW"
  ```

  Tell the user which version it moved from and to, and name the backup.

The block is a shared contract, so an upgrade here is the same upgrade the app's `task-manager setup` would make: both produce the same text.

---

## Step 5: migrate values a contract version renamed

A rename changes which values a UDA allows, so a task still holding the old value sits outside every value the contract names: the app's flow board and any filter on the new value miss it. Run this on **every** setup, upgrade or not, because the app may have upgraded the taskrc already without moving the tasks. The renames so far (mirrors `VALUE_RENAMES` in the app's `mcp/contract.mjs`; add a row to both when a contract version renames a value):

| since | uda | from | to |
|---|---|---|---|
| 4 | `flowstage` | `inbox` | `queued` |
| 5 | `flowstage` | `reviewed` | `in-review` |

The flow stages are the user's, so first check that the new value is one the store's own list allows; when the user's `uda.flowstage.values` does not name it, skip the row, because there is nothing to move the tasks to. Otherwise widen the allowed values for the one command so the old value can be matched, count, and move only when there is something to move. For the v4 row:

```bash
task _get rc.uda.flowstage.values | tr ',' '\n' | grep -qx queued || echo "skip: no queued stage"
VALUES="$(task _get rc.uda.flowstage.values),inbox"
task rc.context=none rc.uda.flowstage.values="$VALUES" flowstage.is:inbox count
task rc.context=none rc.bulk=0 rc.confirmation=off rc.uda.flowstage.values="$VALUES" \
  flowstage.is:inbox modify flowstage:queued
```

Report how many tasks moved. Zero is normal and needs no second command.

---

## Step 6: append the contract

Cases, in precedence order:

- **`# === GTD Configuration ===` present** → already installed. Go to Idempotency below.
- **Only the app's `# === gtd-taskrc-contract ===` present** → the UDAs and urgency coefficients are set already. Append everything *except* the contract-wrapped portion, so the store is not left with two blocks declaring the same keys:

  ```bash
  sed '/# === gtd-taskrc-contract ===/,/# === end gtd-taskrc-contract ===/d' \
    "${CLAUDE_PLUGIN_ROOT}/scripts/taskrc-snippet"
  ```

  Tell the user the app had already configured the shared contract, so you installed the reports, contexts, settings and theme only.
- **Neither marker** → append the snippet whole.

Always wrap what you append in this plugin's own marker, so a future run can detect it:

```
# === GTD Configuration — added by /task:setup ===
... snippet ...
# === end GTD Configuration ===
```

Stream-edit on append; never modify the source snippet file.

### Resolve the theme include path

The snippet ends with a hard-coded `include /usr/local/share/doc/task/rc/dark-256.theme` — correct for Intel Homebrew, wrong on Apple Silicon (`/opt/homebrew/...`). Resolve it before appending:

```bash
brew --prefix 2>/dev/null
```

If `brew --prefix` succeeds, rewrite the line to the absolute resolved path. If `brew` is absent or the theme file does not exist there, leave the literal line — the comment above it already tells the user how to fix it.

---

## Step 7: install `process-inbox` onto `$PATH`

Pick a `$BIN_DIR` already on the user's `$PATH` (`$HOME/.local/bin` is the usual answer; ask if it is not on `$PATH`):

```bash
mkdir -p "$BIN_DIR"
cp "${CLAUDE_PLUGIN_ROOT}/scripts/process-inbox" "$BIN_DIR/"
chmod +x "$BIN_DIR/process-inbox"
```

It calls plain `task`, so nothing needs to be installed alongside it. If the file is missing from this plugin version, don't fail — say so and continue.

---

## Step 8: offer the shell aliases

**Optional, and say so.** They are typing shortcuts (`in`, `next`, `waiting`, `someday-list`, `ready`, `daily`, `tickle`, `ctx-work`/`ctx-home`, `gtd-done`, …) over plain `task`; every skill works without them. Ask before installing.

The plugin copy under `${CLAUDE_PLUGIN_ROOT}/scripts/` is versioned and read-only — its path changes on every upgrade and edits there are lost. Install a user-owned copy:

1. `mkdir -p "$HOME/.local/share/gtd"`
2. If `$HOME/.local/share/gtd/aliases.sh` does not exist, copy the plugin's in.
3. If it exists, `cmp -s` it against the plugin copy. Identical → nothing to do. Different → the user has edited theirs; never clobber it silently. Offer **overwrite** (backing up to `aliases.sh.backup.$(date +%Y%m%d%H%M%S)` first) or **skip** (and print the `diff` command so they can merge by hand).
4. Detect the shell rc — `$SHELL` ending in `zsh` → `~/.zshrc`, `bash` → `~/.bashrc`, otherwise ask — and append idempotently, after showing the exact line and getting confirmation:

   ```bash
   # GTD aliases — added by /task:setup
   source "$HOME/.local/share/gtd/aliases.sh"
   ```

Some alias names are common (`next`, `start`, `stop`). If any collide with something already in their shell, say which, and let them edit their own copy at `$HOME/.local/share/gtd/aliases.sh` — it survives plugin upgrades.

**Set no environment variables.** The plugin reads none of its own: the command is `task` and the store is whatever `task` resolves. If the user needs a non-default store, that is Taskwarrior's `TASKRC`/`TASKDATA` (or `data.location` in `.taskrc`), configured once for Taskwarrior itself — and then the CLI, this plugin, the app and the MCP all follow it without being told separately.

---

## Step 9: verify and summarise

Prove the install rather than asserting it:

```bash
task show report.next 2>&1 | head -3
task rc.verbose=nothing +in count
task _get rc.uda.energy.type 2>/dev/null
```

Then print:

- **Store** — the taskrc and data dir in use.
- **Taskwarrior** — version.
- **Backup** — path, if step 2 wrote one.
- **Upgrade** — contract version moved from and to, if step 4 swapped the block.
- **Migration** — tasks moved per rename in step 5, zero included.
- **Contract** — installed whole, or minus the app's shared portion.
- **Scripts** — `process-inbox` at `$BIN_DIR`.
- **Aliases** — installed and sourced, or declined.
- **Next step** — "Try `/task:capture <a thought>`, then `/task:clarify` to file it." Mention opening a new shell only if aliases were installed.

---

## Idempotency

Safe to re-run, and re-running is how an installed store picks up a newer contract: steps 4 and 5 run before this check, so an older block is upgraded and renamed values migrated without a reinstall. When this plugin's `# === GTD Configuration ===` block is already in `$TASKRC` (or the aliases source line is already in the shell rc), report what is in place and ask whether to **reinstall** — back up, remove the existing block, redo — or **abort**. Never double-install; a second definition of a key silently wins over the first.

Remember the distinction from step 1: the app's `# === gtd-taskrc-contract ===` block **without** this plugin's own marker is not a previous run. That is the app-then-plugin case, which appends the non-contract remainder.
