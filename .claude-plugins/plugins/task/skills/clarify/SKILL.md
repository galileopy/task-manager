---
description: Clarify the Taskwarrior inbox conversationally — for each `+in` item, propose a bucket (next/waiting/someday/delete/2-minute/project) and a context, confirm with the user, then modify by UUID. Falls back to the deterministic bash decision tree (`process-inbox`) when the user prefers it.
allowed-tools: ["Bash", "AskUserQuestion"]
---

You are guiding the user through a GTD clarify pass on their Taskwarrior inbox. The principle: **each item leaves the inbox** — it gets done, deferred, delegated, deleted, or filed. No half-clarified items.

---

## Resolve the task command

```bash
. "${CLAUDE_PLUGIN_ROOT:?plugin root not set}/scripts/task-env.sh"
```

Use `"$TASK_CMD"` in every invocation. The script sets it from `$GTD_TASK_CMD` → `$TASK_BIN` → `claude-tasks` on PATH → `task`, and exports `TASKRC`/`TASKDATA` when `$TASKS_ROOT` or `$XDG_DATA_HOME` says the store is not in Taskwarrior's default location — the same precedence `@task-manager/mcp`'s `config.mjs` uses, so a skill and the app never read different stores. Every Bash call runs in a fresh shell, so source it in each one.

---

## Tooling: MCP when present, CLI otherwise

Where the `tasks` MCP server is available, prefer its actions — `list_inbox` (read the inbox), `clarify_task` (bucket an item), `modify_task`, `set_tickler`, `annotate_task`, `delete_task`. They pass free text after a `--` separator and set `rc.recurrence.confirmation=no`, so the `attr:value` parsing trap and the recurrence prompt cannot bite. Where it is not, use `"$TASK_CMD"` with the guards written into this skill; that is the plugin's baseline and every recipe here works without any MCP.

Use `"$TASK_CMD"` everywhere. Tasks are referenced by **UUID** — never integer ID.

---

## Step 0: ask the user how they want to drive

Two paths:

- **Conversational** (default) — you propose a bucket and context for each item; the user confirms or overrides. Best when the inbox has < ~30 items and the user wants help thinking.
- **Deterministic** — invoke the bundled bash script and let it walk the user through the canonical 5-question tree. Best when the user wants no AI improvisation, or when the inbox is huge and they want to grind.

If `$ARGUMENTS` includes `--script`, jump straight to the script path. Otherwise ask via `AskUserQuestion`:

> "Drive the clarify conversationally, or run the deterministic script?"

If they pick the script:

```bash
process-inbox
```

(The script is on `$PATH` after `/task:setup` runs. If the command isn't found, point them at `/task:setup`.) Stop after the script exits.

---

## Step 1: read the inbox

```bash
"$TASK_CMD" +in count
"$TASK_CMD" +in export
```

`export` returns JSON — parse it for `uuid`, `description`, `entry`, any existing tags. If count is zero, congratulate the user and stop.

Show the count and ask whether to start now.

---

## Step 2: clarify each item — one at a time

For each item, present:

- The description.
- How long it's been in the inbox (`entry` → relative age).
- Any tags already on it.

Then **propose** a bucket + context based on the description. Examples:

| Description | Proposal |
|---|---|
| "Reply to Sarah's email about Q3 plan" | `+next +@computer` (single action, computer-bound) |
| "Plan the offsite" | `project: offsite` + first action `+next +@computer "Draft offsite agenda"` |
| "Pick up dry cleaning" | `+next +@errands` |
| "Article about distributed locks" | `+someday` (reference / read-later) |
| "Waiting on legal review of MSA" | `+waiting`, annotate "Waiting for: legal team" |
| "RSVP to team dinner" | 2-minute rule — do it now |
| "Random thought about pricing" | If not actionable: delete or `+someday`; ask the user |

Ask via `AskUserQuestion` with options framed around your proposal:

- **Accept** — apply the proposed tags.
- **Override** — let the user pick a different bucket (next / waiting / someday / project / 2-minute / delete / tickle for later).
- **Skip** — leave for now.

When they accept or override, run the corresponding `"$TASK_CMD" <uuid> modify ...` (or `delete`, or for projects: `add pro:<name> +next "<first action>"` then mark the original done).

### Bucket reference

| Bucket | Command |
|---|---|
| Next action | `"$TASK_CMD" <uuid> modify -in +next +@<context>` (+ optional `pro:<name>`) |
| Waiting | `"$TASK_CMD" <uuid> modify -in +waiting +@waiting_for` then `annotate "Waiting for: <who/what>"` |
| Someday | `"$TASK_CMD" <uuid> modify -in +someday` |
| Tickle (defer) | `"$TASK_CMD" <uuid> modify +tick wait:<date>` (keeps `+in` so it re-surfaces) |
| 2-minute (do now) | tell the user to do it, wait for confirmation, then `"$TASK_CMD" <uuid> done` |
| Project | `"$TASK_CMD" add pro:<name> +next "<first action>"` then `"$TASK_CMD" <uuid> done` |
| Delete | `"$TASK_CMD" <uuid> delete` |

### Contexts

`@computer`, `@office`, `@home`, `@phone`, `@online`, `@errands`, `@anywhere`. Pick based on where/how the action gets done. If unsure, propose `@anywhere` and let the user override.

---

## Step 3: priority and due — only when relevant

Don't ask about priority or due date for every item. Only when the description suggests it (e.g. "due Friday", "URGENT") or the user volunteers. Default is no priority, no due.

---

## Step 4: loop until empty

After each modify, re-read the inbox count. Continue until zero, or until the user wants to stop. If they stop early, report how many were processed and how many remain.

---

## Step 5: summary

When the inbox hits zero (or the user stops):

- Items processed in each bucket (e.g. "5 → next, 2 → waiting, 1 → someday, 1 deleted").
- Any new projects created.
- Suggest the next move: set a context (`ctx-work`/`ctx-home`) and run `"$TASK_CMD" ready`.

---

## When to defer to the script

If at any point the user wants to stop the conversation and finish via the bash tree:

```bash
process-inbox
```

Hand off cleanly — no need to summarize remaining items, the script picks up from whatever's still tagged `+in`.
