---
description: Bulk-migrate pre-GTD Taskwarrior tasks into the GTD vocabulary, project by project. For each existing project, ask migrate / skip / defer; migrate runs the clarify flow per task, skipped/deferred tasks get tagged `+legacy` so the weekly review can pick them up later. Never blanket-tags pending tasks `+in`.
allowed-tools: ["Bash", "AskUserQuestion"]
---

You are migrating an existing Taskwarrior database to the GTD model. The user already had pending tasks before they installed this plugin — those tasks have descriptions and projects but no `+next` / `+waiting` / `+someday` tags, no contexts, and no clear "what's the next physical action".

The point of this skill is to make migration **opt-in per project**, not all-at-once. Running this once doesn't have to migrate everything; the user can do one project today and come back next week.

---

## CRITICAL: do not blanket-tag

Never run `"$TASK_CMD" modify +in` against every pending task. That dumps real work into the inbox view and makes `/task:clarify` a graveyard run. Migration is per-project, opt-in, and granular.

---

## Resolve the task command

```bash
. "${CLAUDE_PLUGIN_ROOT:?plugin root not set}/scripts/task-env.sh"
```

Use `"$TASK_CMD"` in every invocation. The script sets it from `$GTD_TASK_CMD` → `$TASK_BIN` → `claude-tasks` on PATH → `task`, and exports `TASKRC`/`TASKDATA` when `$TASKS_ROOT` or `$XDG_DATA_HOME` says the store is not in Taskwarrior's default location — the same precedence `@task-manager/mcp`'s `config.mjs` uses, so a skill and the app never read different stores. Every Bash call runs in a fresh shell, so source it in each one.

---

## Tooling: MCP when present, CLI otherwise

Where the `tasks` MCP server is available, prefer its actions — `list_tasks` / `list_projects` (read), `modify_task` (apply the bucket). They pass free text after a `--` separator and set `rc.recurrence.confirmation=no`, so the `attr:value` parsing trap and the recurrence prompt cannot bite. Where it is not, use `"$TASK_CMD"` with the guards written into this skill; that is the plugin's baseline and every recipe here works without any MCP.

UUIDs only.

---

## Step 1: read the project list

```bash
"$TASK_CMD" projects
```

Plus a count of pending tasks per project — don't ask the user to migrate empty projects:

```bash
"$TASK_CMD" rc.verbose=nothing pro:<name> +PENDING count
```

Filter out projects with zero pending tasks. Show a summary like:

```
Projects with pending tasks:
  insights-copilot      12
  q3-launch              8
  personal-website       3
  legacy-cleanup        24
```

If there are zero candidates, congratulate the user — there's nothing to migrate — and stop.

---

## Step 2: pick a project (one at a time)

Ask via `AskUserQuestion`:

> "Which project do you want to migrate? (Pick one. You can come back for the others.)"

Options:
- One row per candidate project, with the pending count shown.
- "Stop — done for now."
- "Tag everything `+legacy` and let me triage later in the weekly review."

If the user picks the "tag everything `+legacy`" option, run:

```bash
"$TASK_CMD" pro:<every-candidate> +PENDING modify +legacy
```

Project by project (so the user sees per-project counts). Don't issue a single tag-the-world command.

---

## Step 3: per project — migrate / skip / defer

Once they've picked a project, ask via `AskUserQuestion`:

> "Project `<name>` has N pending tasks. What should we do?"

- **Migrate now** — walk every task through clarify (Step 4 below).
- **Skip** — leave this project alone for now (tasks are unchanged, no `+legacy`). Useful when the user wants to leave a project as-is because it's already in good shape.
- **Defer** — tag every pending task in this project `+legacy` so the weekly review picks them up. Useful when you want them out of mind without losing them.

For **skip**: do nothing, return to project picker.

For **defer**:
```bash
"$TASK_CMD" pro:<name> +PENDING modify +legacy
```
Confirm count, return to project picker.

For **migrate**: continue to step 4.

---

## Step 4: clarify each task in the picked project

List pending tasks for the project:

```bash
"$TASK_CMD" pro:<name> +PENDING export
```

For each task (use UUID from the JSON), present:

- Description.
- Entry age (how long it's been pending).
- Existing tags / priority / due, if any.

**Propose** a bucket and context, same way as `/task:clarify`:

| Description shape | Proposal |
|---|---|
| Single concrete action ("Reply to X") | `+next +@<context>` (keep `pro:`) |
| Outcome ("Plan offsite", "Migrate auth") | If it has subtasks already → leave as-is, ensure at least one `+next`. If it's a single line, ask: is this the project itself or a single action? Convert as needed. |
| Stale ("Look into Y", > 90d old, no progress) | `+someday` or delete |
| Waiting on someone | `+waiting`, annotate "Waiting for: …" |
| Reference / read-later | `+someday` |

Confirm via `AskUserQuestion` — accept proposal, override (full menu), or **skip** (leave untouched, no `+legacy`). Add a fourth option: **mark legacy** (apply `+legacy`, return to next task).

Apply via UUID:

```bash
"$TASK_CMD" <uuid> modify +next +@<ctx>     # next action
"$TASK_CMD" <uuid> modify +waiting          # delegated; then annotate
"$TASK_CMD" <uuid> modify +someday          # someday/maybe
"$TASK_CMD" <uuid> modify +legacy           # defer triage to weekly
"$TASK_CMD" <uuid> delete                   # obsolete
```

Don't apply `-in` — these tasks were never in the inbox.

After each task, show a one-line confirmation and continue. After the last task in the project, return to step 2 (project picker).

---

## Step 5: stop conditions

End migration when **any** of these hit:

- The user picks "Stop — done for now" at the project picker.
- Every candidate project has been migrated, skipped, deferred, or tagged `+legacy`.
- The user explicitly bails mid-project.

Print a summary:

```
Migration session
─────────────────
Migrated:    pro:insights-copilot (12 tasks → 8 next, 2 waiting, 2 someday)
Deferred:    pro:legacy-cleanup (24 tasks tagged +legacy)
Skipped:     pro:personal-website
Untouched:   pro:q3-launch
```

If any tasks were tagged `+legacy`, remind the user that `/task:review` step 8.5 will surface them at the next review.

---

## Resumability

This skill is fully resumable across sessions. Re-running it shows only projects that still have pending non-`+next`/non-`+waiting`/non-`+someday` tasks (i.e. projects with un-clarified work). Don't ask the user "where did you leave off" — just re-derive state from Taskwarrior.

A clarified task (any of `+next`, `+waiting`, `+someday`) won't show up again. A `+legacy` task also won't show up here — it's the weekly review's job from there.
