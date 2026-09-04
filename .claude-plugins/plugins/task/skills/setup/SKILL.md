---
description: One-time setup for the GTD-on-Taskwarrior workflow. Picks (or creates) a Taskwarrior data dir, resolves the task command, detects report-name conflicts (notably `next`), backs up `.taskrc`, appends the GTD snippet, copies any plugin scripts to PATH, sources the aliases, and exports `GTD_TASK_CMD` into the user's shell rc.
allowed-tools: ["Bash", "Read", "Edit", "Write", "AskUserQuestion"]
---

You are running the one-time install for the `gtd` plugin. Walk the user through it conversationally — every step is interactive and reversible. Don't skip ahead; confirm at each decision point.

The plugin root is `${CLAUDE_PLUGIN_ROOT}`. The two source files you'll install from are:

- `${CLAUDE_PLUGIN_ROOT}/scripts/taskrc-snippet`
- `${CLAUDE_PLUGIN_ROOT}/scripts/aliases.sh`
- `${CLAUDE_PLUGIN_ROOT}/scripts/task-env.sh`

Plus the executable under `${CLAUDE_PLUGIN_ROOT}/scripts/` that is meant for `$PATH` — `process-inbox` — which gets copied into `$PATH` (see step 6), **together with `task-env.sh`**: the script sources it from its own directory to resolve the task command and store, and falls back to an inline copy of the same precedence when it is missing. Copy whatever's executable there, never fail on missing.

---

## Step 0: prerequisites

Check Taskwarrior is installed:

```bash
command -v task >/dev/null 2>&1 && task --version
```

If absent, print install hints (`brew install task`, `apt install taskwarrior`, `dnf install task`) and abort.

---

## Step 1: pick the data dir

Don't assume. Detect candidates and ask:

1. **`$TASKDATA`** if exported.
2. **The dir resolved by `claude-tasks`** if that alias/binary exists. Run `command -v claude-tasks` and, if found, try to inspect its definition (`type claude-tasks`) to extract any `TASKRC=...` / `TASKDATA=...` it sets.
3. **`$HOME/.task/`** — the Taskwarrior default.
4. **Any path the user names.**

Present the discovered candidates with `AskUserQuestion`. Two top-level options:

- **Reuse an existing dir** — pick from the list, or paste a path.
- **Create new** — propose `$HOME/.claude-tasks/` (containing `.taskrc` and `.task/`). User can override the path.

For both branches, capture two values for use in later steps:

- `GTD_TASK_DIR` — the data dir
- `GTD_TASK_CMD` — the command (alias or binary) that points Taskwarrior at that dir

If the environment already carries `TASKS_ROOT` (the task-manager app's answer for where the store lives) or `TASK_BIN` (the binary it was pointed at), take those as the default rather than asking: the app and this plugin are meant to share one store, and `scripts/task-env.sh` already resolves in that order. Offer the choice only when neither is set.

---

## Step 2: if creating new — generate `.taskrc` and point the store at it

When the user picked **create new**:

1. `mkdir -p "$GTD_TASK_DIR/.task"`
2. Write a minimal `.taskrc` at `$GTD_TASK_DIR/.taskrc`:
   ```
   data.location=$GTD_TASK_DIR/.task
   ```
   (Expand `$GTD_TASK_DIR` to its absolute path before writing.)
3. Record the store in the **environment**, not in an alias — `export TASKS_ROOT="<dir>"` in the shell rc (step 8). `task-env.sh` derives `TASKRC`/`TASKDATA` from it, so a bare `task` and every skill read that store.
4. Offer a convenience alias for interactive use if the user wants one (default name `claude-tasks`, or `gtd-tasks` if taken):
   ```bash
   alias claude-tasks='task'
   ```
   It is a typing shortcut only. **Do not set `GTD_TASK_CMD` to an alias name.**

When the user picked **reuse existing**:

- `GTD_TASK_DIR` = the dir they picked; `TASKS_ROOT` = its parent if the layout is `<root>/.taskrc` + `<root>/.task`, otherwise set `TASKRC`/`TASKDATA` explicitly.

### `GTD_TASK_CMD` must name an executable

Set it **only** when the task command is an executable file — a real wrapper script, or a `task` binary outside `$PATH` (in which case `TASK_BIN` is the better variable). Leave it unset otherwise.

An alias or shell function is not a command a script can run: aliases are not inherited by the non-interactive shell every skill executes in, so `GTD_TASK_CMD=claude-tasks` yields "command not found" at the first call. `task-env.sh` guards against it — it requires each candidate to resolve to an executable file, skips the rest with a warning on stderr, and falls back to `task` — but a store that was only reachable *through* that alias is then silently the wrong store, which is why the store belongs in `TASKS_ROOT` where both the skills and the app can see it.

Confirm the resolved command to the user before continuing, and say which of the two variables (if either) you are setting.

---

## Step 3: detect naming conflicts

Skip this step entirely when the dir was just created (the `.taskrc` is fresh — no conflicts possible).

Otherwise list what's already configured:

```bash
"$GTD_TASK_CMD" show report.in report.next report.waiting report.someday report.ready 2>&1 | grep -v 'No matches'
"$GTD_TASK_CMD" show context 2>&1
```

For each conflict — most importantly **`report.next`** — ask the user via `AskUserQuestion` how to resolve it. Two options per conflict:

- **Rename the existing report** to a more semantic name. The canonical case is `next` → `today` (when the existing filter is something like `+tick or due:today`). Suggest a name based on the existing filter; let the user override.
- **Prefix the new GTD report** (e.g. ship as `gtd-next`) and leave the existing one alone.

Capture each decision. You'll use them in step 5 to customize the snippet.

Same logic for any other collisions you find with the GTD vocabulary (`in`, `waiting`, `someday`, `ready`).

---

## Step 4: snapshot `.taskrc`

If the file already existed before init touched it (i.e. reuse path):

```bash
cp "$TASKRC" "${TASKRC}.backup.$(date +%Y%m%d%H%M%S)"
```

Tell the user the backup path. Skip this step on the create-new path.

---

## Step 5: append the snippet

### First: detect existing contract blocks

Two markers matter here. Grep the target `.taskrc` for both before doing anything else:

```bash
grep -c '# === GTD Configuration' "$TASKRC" 2>/dev/null   # this plugin's own marker
grep -c '# === gtd-taskrc-contract ===' "$TASKRC" 2>/dev/null  # the web-app's shared contract
```

The second marker belongs to the Taskwarrior web-app (`~/repos/tasks/workspace`), which shares one store with this plugin. Its contract block declares the exact same UDAs and urgency coefficients this snippet does — the block wrapped in `# === gtd-taskrc-contract ===` / `# === end gtd-taskrc-contract ===` in `scripts/taskrc-snippet`. Three cases:

- **This plugin's own `# === GTD Configuration ===` marker present** → already installed. Fall through to the Idempotency section (refuse / reinstall). Handle this first; it takes precedence.
- **Neither marker present** (fresh install / today's main path) → append the full snippet as described below.
- **Only the app's `# === gtd-taskrc-contract ===` marker present** (app-then-plugin) → the UDAs and urgency coefficients are already set by the app. Append everything **except** the contract-wrapped portion of the snippet, so the store isn't left with two blocks declaring the same keys. Splice it out on append (source file stays untouched):

  ```bash
  sed '/# === gtd-taskrc-contract ===/,/# === end gtd-taskrc-contract ===/d' \
    "${CLAUDE_PLUGIN_ROOT}/scripts/taskrc-snippet"
  ```

  Still wrap what you *do* append in this plugin's own `# === GTD Configuration ===` marker (below) so re-run detection keeps working. Report to the user that the app's contract was already configured, so you installed the reports/contexts/settings/theme/aliases only and skipped the UDAs/urgency it had already set.

### Append

If there were no conflicts (fresh dir, or the user chose **prefix new** for everything), append the snippet verbatim — or, in the app-then-plugin case above, the contract-spliced snippet:

```bash
cat "${CLAUDE_PLUGIN_ROOT}/scripts/taskrc-snippet" >> "$TASKRC"
```

If there were conflicts the user resolved by **renaming existing**, you need to:

1. Read the existing report block from the snapshot you just made.
2. Re-emit it under the new name (e.g. `report.today.columns=...`, copying labels/filter/sort from the original `report.next.*`).
3. Append the snippet.

If a conflict was resolved by **prefix new**, rewrite the corresponding block in the snippet before appending (e.g. replace `report.next.` with `report.gtd-next.`). Stream-edit on append; do not modify the source snippet file.

Always wrap the appended block with a marker comment so future runs can detect "GTD already installed":

```
# === GTD Configuration — added by /task:setup ===
... snippet ...
# === end GTD Configuration ===
```

If the marker is already present, refuse to append and tell the user to remove the existing block first. Don't double-append.

### Resolve the theme include path

The snippet ends with a hard-coded `include /usr/local/share/doc/task/rc/dark-256.theme`. That path is correct for Intel Homebrew but wrong on Apple-Silicon Homebrew (`/opt/homebrew/...`). Before appending, resolve the real prefix:

```bash
brew --prefix 2>/dev/null
```

If `brew --prefix` succeeds, stream-edit the `include /usr/local/...` line so its prefix matches (e.g. `include $(brew --prefix)/share/doc/task/rc/dark-256.theme`, expanded to the absolute path). If `brew` is absent or the resolved theme file doesn't exist, leave the literal `/usr/local/...` line as-is — the "adjust path or remove if not present" comment above it already tells the user how to fix it. Don't modify the source snippet file; edit on append like the other conflict rewrites.

---

## Step 6: copy bundled scripts to PATH

Pick a target dir from `$PATH`:

1. `$HOME/.local/bin` if it's already in `$PATH`. Create if missing.
2. Otherwise ask the user where to install (default offer: `$HOME/.local/bin` plus a one-liner to add it to `$PATH`).

For each executable file under `${CLAUDE_PLUGIN_ROOT}/scripts/` (excluding `aliases.sh` and `taskrc-snippet`):

```bash
cp "${CLAUDE_PLUGIN_ROOT}/scripts/<file>" "$BIN_DIR/"
chmod +x "$BIN_DIR/<file>"
```

Then copy the shared resolver alongside them, so a script run from `$PATH` resolves the command and store the same way the skills do:

```bash
cp "${CLAUDE_PLUGIN_ROOT}/scripts/task-env.sh" "$BIN_DIR/"
```

This installs `process-inbox` (the executable in `scripts/`, excluding `aliases.sh`, `taskrc-snippet` and `task-env.sh`) plus `task-env.sh` itself. If for some reason an expected file is missing, don't fail — copy whatever's there and continue.

---

## Step 7: install `aliases.sh` to a user-editable location and source it

The plugin copy of `aliases.sh` lives under `${CLAUDE_PLUGIN_ROOT}/scripts/`, which is versioned and read-only — its path changes on every plugin upgrade, and any edits there get blown away. Install a user-owned copy under `$HOME/.local/share/gtd/aliases.sh` instead, then source that.

1. Ensure the destination dir exists:

   ```bash
   mkdir -p "$HOME/.local/share/gtd"
   ```

2. Install the aliases file:

   - If `$HOME/.local/share/gtd/aliases.sh` does not exist, copy it in:

     ```bash
     cp "${CLAUDE_PLUGIN_ROOT}/scripts/aliases.sh" "$HOME/.local/share/gtd/aliases.sh"
     ```

   - If it already exists, compare against the plugin copy:

     ```bash
     cmp -s "${CLAUDE_PLUGIN_ROOT}/scripts/aliases.sh" "$HOME/.local/share/gtd/aliases.sh"
     ```

     If identical, do nothing. If they differ, the user has likely edited their copy — never silently clobber it. Use `AskUserQuestion` with two options:

     - **Overwrite** — back the current file up to `$HOME/.local/share/gtd/aliases.sh.backup.$(date +%Y%m%d%H%M%S)`, then copy the plugin version over.
     - **Skip** — leave the user's copy untouched. Note that new aliases shipped in this plugin version won't appear until they merge them in manually; print a one-liner diff command (`diff "${CLAUDE_PLUGIN_ROOT}/scripts/aliases.sh" "$HOME/.local/share/gtd/aliases.sh"`) so they can review.

3. Detect the shell rc:

   - `$SHELL` ends in `zsh` → `~/.zshrc`
   - `$SHELL` ends in `bash` → `~/.bashrc`
   - Otherwise ask.

4. Append (idempotently — grep for the source line first):

   ```bash
   # GTD aliases — added by /task:setup
   source "$HOME/.local/share/gtd/aliases.sh"
   ```

If the user picked the **prefix new** option for any aliases that collide with the script (e.g. their existing `next` shell alias), surface the collision now and let them either:
- Edit `$HOME/.local/share/gtd/aliases.sh` to remove or rename the conflicting line (the file is now user-owned and survives plugin upgrades), or
- Accept the override.

(Alias collisions are resolved manually after install.)

---

## Step 8: export env vars

Append to the same shell rc, idempotently:

```bash
# GTD task store — added by /task:setup
export TASKS_ROOT="<resolved>"
export GTD_TASK_DIR="<resolved>"
```

Skip `TASKS_ROOT` when the store is already at Taskwarrior's default (`$HOME/.taskrc` + `$HOME/.task`) — it resolves there anyway, and an export that restates the default is one more thing to keep true. Skip `GTD_TASK_DIR` if redundant for the same reason.

Add `export GTD_TASK_CMD="<resolved>"` **only** if the resolved command is an executable file (see step 2); prefer `export TASK_BIN="<path>"` for a `task` binary outside `$PATH`. Never export either as an alias name.

Ask before writing — show the exact lines and the target file, get confirmation.

---

## Step 9: summary

Print a final block with:

- **Data dir** in use.
- **Task command** resolved (`$GTD_TASK_CMD`).
- **Reports installed** (which slot, original vs renamed, prefixed if any).
- **Backup file** path (if step 4 ran).
- **Scripts installed** to `$BIN_DIR` (or "none in this version").
- **Shell rc** modified, with the lines added.
- **Next step:** "Open a new shell (or `source <rc>`) and try `in some thought` to capture your first inbox item."

---

## Idempotency

This skill should be safe to re-run. If it detects:

- An existing `# === GTD Configuration ===` block in `.taskrc`
- An existing `source "$HOME/.local/share/gtd/aliases.sh"` line in the shell rc (grep for the literal `.local/share/gtd/aliases.sh` path)
- An existing `export GTD_TASK_CMD=...` in the shell rc

…report what's already in place and ask whether the user wants to **reinstall** (remove existing markers, redo from scratch) or **abort**. Never silently double-install.

Note the distinction from the web-app's contract marker (Step 5): a `# === gtd-taskrc-contract ===` block **without** this plugin's own `# === GTD Configuration ===` block does *not* mean GTD is installed — it means the app set the shared UDAs/urgency first. That's the app-then-plugin case, which appends (minus the contract portion), not a re-run. Only this plugin's own marker triggers the reinstall/abort prompt above.
