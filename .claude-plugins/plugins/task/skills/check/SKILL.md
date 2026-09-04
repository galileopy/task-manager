---
description: Look up one Taskwarrior task and print its full detail. Given an integer id or a UUID prefix, resolve it directly; given free-text keywords, search descriptions and annotations and expand a single clear match, otherwise list candidates for disambiguation. Read-only.
argument-hint: "<id|uuid-prefix|keywords>"
allowed-tools: ["Bash"]
---

Resolve the argument to a single task in the Taskwarrior store and print it in full. Read-only — never modifies, completes, or deletes anything.

Reference tasks by **short UUID** (leading 8 chars) in output; keep the full UUID for any lookup. UUID matching is **prefix-based** — a last-4 suffix does not resolve.

---

## Resolve the task command

```bash
. "${CLAUDE_PLUGIN_ROOT:?plugin root not set}/scripts/task-env.sh"
```

Use `"$TASK_CMD"` in every invocation. The script sets it from `$GTD_TASK_CMD` → `$TASK_BIN` → `claude-tasks` on PATH → `task`, and exports `TASKRC`/`TASKDATA` when `$TASKS_ROOT` or `$XDG_DATA_HOME` says the store is not in Taskwarrior's default location — the same precedence `@task-manager/mcp`'s `config.mjs` uses, so a skill and the app never read different stores. Every Bash call runs in a fresh shell, so source it in each one.

---

## Input

The skill takes one optional argument, `$ARGUMENTS`:

- **Empty** → ask the user for an id, a UUID prefix, or a few keywords, then proceed.
- **An integer** (e.g. `111`) → treat as a Taskwarrior **id** (relative — resolve to the full
  UUID before reporting, and warn that ids shift).
- **A hex UUID prefix** (e.g. `1769752e` or a longer leading run) → treat as a **UUID**.
- **Anything else** → treat as **keywords** for a substring search.

If the argument is ambiguous between an id and a UUID (a short all-digit-and-hex run), try the UUID/id resolution first; fall back to keyword search only if it resolves to nothing.

---

## Recipe

### 1 — id or UUID given

```bash
"$TASK_CMD" <arg> export
```

This accepts both an integer id and a UUID prefix and returns the task as JSON.

- **Exactly one task** → print it in full (step 3).
- **No task** ("No matches" / empty) → say so, then retry the argument as **keywords**
  (step 2) in case the user typed a word, not an id.
- **More than one** (a short prefix matching several UUIDs) → list the matches by short UUID +
  description and ask which.

### 2 — keywords given

Search descriptions and annotations, case-insensitively:

```bash
"$TASK_CMD" rc.search.case.sensitive=no status:any /<keywords>/ export
```

Rank the results by urgency, descending.

> Where the `tasks` MCP server is available, `mcp__tasks__list_tasks(status: "all", search: "<keywords>")` does the same search (substring over description **and** annotations, urgency-ordered) and is preferred. Fall back to the CLI above when no MCP tool is present.

- **One match** → print it in full (step 3).
- **A few matches** → print a compact list: short UUID · project · state tag(s) · description.
  Offer to expand any one to full detail. Do not dump long annotation bodies in the list view.
- **Many matches** → show the top ~10 by urgency, say how many were elided, and suggest
  narrower keywords.
- **None** → say nothing matched and suggest different keywords. If the keywords looked like
  they might be an id/UUID, note that step 1 also found nothing.

A ticket key (e.g. `ABC-3437`) is just a keyword search — no special handling needed.

### 3 — Output for a single task

Print the resolved task as a compact, readable block, not raw JSON:

- **Header:** description, with the short UUID as a `[label]` and the state at a glance
  (`pending` / `completed` / `deleted`, and `ACTIVE` if started).
- **Fields present:** project, tags, priority, urgency, due/wait/scheduled, and any GTD UDAs
  that are set (context, energy, brainpower, estimate, waitingon, gtdnote).
- **Annotations:** each with its date, in order — these carry the ticket/MR URLs and history.
- **Full UUID** on its own line at the end (so it can be copied for a mutation).

Omit empty fields rather than printing them blank. Keep it to what's set.

---

## Notes

- Read-only: this skill never writes. To change a task, hand its full UUID to `/task:capture`
  (for `done`) or `/task:clarify` (for bucketing).
- `status:any` is used on the keyword path so completed and deleted tasks are findable too; say
  which state a match is in rather than implying it's pending.
