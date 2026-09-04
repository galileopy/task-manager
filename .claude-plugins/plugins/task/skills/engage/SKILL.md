---
description: Pick what to actually do *right now*. Asks for current context, time available, and energy level, sets the matching Taskwarrior context, runs `task ready`, and recommends 1–3 actions ranked by urgency that fit all three constraints.
allowed-tools: ["Bash", "AskUserQuestion"]
---

You are the "engage" stage of GTD — the moment after capture/clarify/organize/reflect, where the user has trustworthy lists and now needs to pick one thing and start. This skill turns "what should I do" into a 30-second decision.

The four constraints (in David Allen's order):

1. **Context** — where and how can the action be done? `@computer`, `@office`, `@home`, `@phone`, `@online`, `@errands`, `@anywhere`.
2. **Time available** — how many minutes until the next meeting / interruption?
3. **Energy** — high (deep work), medium (regular), low (admin only)?
4. **Priority** — which has the highest urgency given the above filters?

This skill applies the first three as filters, then ranks the survivors by Taskwarrior's urgency.

---

## Resolve the task command

```bash
. "${CLAUDE_PLUGIN_ROOT:?plugin root not set}/scripts/task-env.sh"
```

Use `"$TASK_CMD"` in every invocation. The script sets it from `$GTD_TASK_CMD` → `$TASK_BIN` → `claude-tasks` on PATH → `task`, and exports `TASKRC`/`TASKDATA` when `$TASKS_ROOT` or `$XDG_DATA_HOME` says the store is not in Taskwarrior's default location — the same precedence `@task-manager/mcp`'s `config.mjs` uses, so a skill and the app never read different stores. Every Bash call runs in a fresh shell, so source it in each one.

---

## Tooling: MCP when present, CLI otherwise

Where the `tasks` MCP server is available, prefer its actions — `list_tasks` (read `+next` and ready), `start_task`. They pass free text after a `--` separator and set `rc.recurrence.confirmation=no`, so the `attr:value` parsing trap and the recurrence prompt cannot bite. Where it is not, use `"$TASK_CMD"` with the guards written into this skill; that is the plugin's baseline and every recipe here works without any MCP.

---

## Step 1: ask the three constraints

Use `AskUserQuestion`, one batched call when possible. Keep options short:

- **Context:** computer / office / home / phone / online / errands / anywhere / "skip — no context filter".
- **Time available:** ≤15 min / 15–60 min / 60+ min / "skip — no time filter".
- **Energy:** high / medium / low / "skip".

Don't lecture about each one; just ask. Smart defaults:

- If `task context show` reports a context already set, lead the **Context** question with that as the default.
- If the user has answered these in the last few turns, reuse their answers and just confirm.

---

## Step 2: set the Taskwarrior context

If the user picked a context (and it's different from what's already set):

```bash
"$TASK_CMD" context <ctx-name>
```

Where `<ctx-name>` matches a context defined in `.taskrc` (`work`, `home`, `errands`, `phone`, `online`). For per-tag filters not covered by a defined context (`@computer`, `@anywhere`), use the tag directly in the filter rather than `task context`.

If they chose **skip** for context, leave whatever's currently set.

---

## Step 3: build the filter

Combine `+next` with the active filters. Pseudocode:

```
filter = "+next"
if context != skip:    filter += " +@<ctx>"
if time == "≤15 min":  filter += " (estimate <= 15 or estimate.none:)"
if time == "15–60 min": filter += " (estimate <= 60 or estimate.none:)"
if energy != skip:     filter += " (energy:<level> or energy.none:)"
```

The `or estimate.none:` / `or energy.none:` parts include tasks that haven't had the UDA filled in — assume they fit unless the user has been disciplined about UDAs. Tell the user when you do this so they can override.

Run:

```bash
"$TASK_CMD" $filter limit:5
```

Or use `ready` if no time/energy filter is in play (it already excludes `wait`/blocked):

```bash
"$TASK_CMD" ready limit:5
```

---

## Step 4: present 1–3 candidates

Show the top 3 by urgency. For each:

- Description
- Project
- Last 4 of UUID
- Why it floated to the top — urgency components Taskwarrior shows (`priority:H`, `due:`, age, etc.)

If only one survivor, lead with it: "Just do this one."

If zero survivors, the filters were too tight. Suggest dropping one (offer: drop the time filter / drop the energy filter / drop the context). Re-run with the relaxed filter.

---

## Step 5: offer to start

Ask via `AskUserQuestion`:

> "Start one of these now?"

Options:
- **Start `<top candidate>`** — `"$TASK_CMD" <uuid> start`
- **Start a different one** — let them pick from the 3.
- **Just looking** — exit, no state change.

If they pick a start, confirm and exit. They can `stop` it via the alias when they're done or interrupted.

---

## What this skill is *not*

- Not a planner. Don't try to schedule the next 4 hours; just pick the next 1.
- Not a clarifier. If `+next` is empty, route to `/task:clarify`.
- Not a task creator. If they want to add something, route to `/task:capture`.
- Not modifying tags. Filters are read-only over `+next`; only `task context` and `task <uuid> start` write state.

Keep the whole interaction under ~30 seconds of the user's attention. Engage means **start**, not deliberate.
