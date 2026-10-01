# task

Task management on Taskwarrior — capture, look up, clarify, engage, and keep the store honest.

Every skill and bundled script drives the **plain `task` CLI** against Taskwarrior's default store. No wrapper, no alias, no command or store variable of the plugin's own: what `task` reads when you type it is what the skills read. Tasks are addressed by **UUID** throughout — never by integer id.

**New here?** Run `/task:setup` once, then `/task:capture <thought>` to put something in the inbox and `/task:clarify` to file it.

Companion to [`@galileopy/task-manager`](https://github.com/galileopy/task-manager) — the dashboard and MCP server over the same store. `task-manager setup` and `/task:setup` install the same `.taskrc` contract; either one is enough.

## Skills

### `/task:capture`

Write tasks into the store. Three actions, routed off the first argument.

- `capture` (alias `in`) — pure inbox dump (`+in`). No project, no fuzzy-match, no clarifying questions. Splits on `;` / newlines for multi-item paste.
- `add` — explicit task creation with project-name validation. Fuzzy-matches similar projects via `AskUserQuestion` (`coplito` → `copilot`, `insights` → `insights-copilot`).
- `done` — resolves the input to a UUID, shows the task, marks it complete.

### `/task:check`

Look up **one** task and print it in full. Read-only.

- An integer id or a UUID prefix resolves directly; free text runs a case-insensitive substring search over descriptions **and** annotations.
- A single clear hit expands to full detail (fields, annotations with dates, full UUID last); several hits list by short UUID for disambiguation.
- Uses `mcp__tasks__list_tasks` where the `tasks` MCP server is present, the CLI otherwise.

### `/task:clarify`

Empty the inbox conversationally. Each `+in` item leaves the inbox in one pass — done, deferred, delegated, deleted, or filed — proposed by Claude, confirmed by the user, applied by UUID. Falls back to the deterministic `process-inbox` script when the user wants no AI in the loop.

### `/task:engage`

Pick what to do **right now**. Asks for current context, time available and energy level, sets the matching Taskwarrior context, runs `task ready`, and recommends 1–3 actions ranked by urgency that fit all three constraints.

### `/task:review`

Store-hygiene pass — maintenance of the data, not a planning ritual.

- Inbox to zero, stale `+next`, `+waiting` follow-ups, stuck projects (pending work but no `+next`), `+legacy` triage, someday sweep, then a system-status snapshot.
- `--quick` runs the read-only subset (counts, stuck projects, snapshot).

### `/task:import`

Bring an **existing** Taskwarrior store into the tag vocabulary, per project and opt-in. Per project: migrate now (clarify every task), skip, or defer (tag `+legacy` for `/task:review` to pick up). Never blanket-tags pending tasks `+in`. Fully resumable — state is re-derived from the store, so one project today and the rest next week is a supported way to run it.

### `/task:setup`

One-time install into the default store, idempotent. Verifies Taskwarrior is present, backs up `~/.taskrc`, appends the config contract (UDAs + urgency coefficients + reports + contexts), installs `process-inbox` onto `$PATH`, and offers the shell aliases. Sets no environment variables.

Two gates where it **stops instead of guessing**:

- **A config collision** — the existing `.taskrc` already defines `report.next`, a context, or one of the UDAs. It backs up, prints the colliding keys, and hands the choice back: rename yours, or accept the plugin's. Appending a second definition of a key is never the answer — Taskwarrior takes the last one, so the file would stop describing its own behaviour.
- **Un-clarified tasks** — the store holds pending tasks with no state tag. Run `/task:import` first, then re-run setup. The contract's reports filter on those tags, so installing first would show an empty `next` list over a store full of real work.

## Bundled scripts

Under `scripts/`, installed by `/task:setup`:

- `taskrc-snippet` — the `.taskrc` contract: the GTD UDAs (`context`, `energy`, `brainpower`, `estimate`, `waitingon`, `gtdnote`, `gtdparent`, `flowstage`, `rank`), urgency coefficients, and report definitions.
- `process-inbox` — deterministic inbox clarify, no AI in the loop. Copied to `$PATH`.
- `aliases.sh` — **optional** shell aliases and functions (`in`, `next`, `waiting`, `someday-list`, `ready`, `daily`, `tickle`, `ctx-work`/`ctx-home`, `gtd-done`, …) over plain `task`, installed to a user-owned copy and sourced from the shell rc. Typing shortcuts only — every skill works without them.

## Conventions

The vocabulary the skills read and write. A store that follows it works with every skill here and with the task-manager dashboard.

### Buckets — the state tags

A task is in **exactly one** state. When changing state, *replace* the tag (`tags:` set-replacement) rather than adding to it; never `+someday +waiting`, never `+next` on a started task.

| Tag | Meaning |
|---|---|
| `+in` | Inbox. Captured, not yet clarified: no project, no decisions. |
| `+next` | Actionable and on the active list. |
| `+someday` | Deferred with no date; parked until a review promotes it. |
| `+waiting` | Blocked on someone else. Who, in the `waitingon` UDA. |

Started (`start`ed) is its own state — a task in progress carries no `+next`. Completed is `done`; dropped is `delete` (Taskwarrior has no "cancel", and a delete is recoverable until purge).

**`+tick` is not a state.** It's a deferral marker that pairs with `wait:` / `due:` to keep a task out of the list until a date, and it sits *on top of* whatever state the task is in — `+someday +tick` is correct and must not be collapsed. Topic tags (`api`, `infra`, `reviews`, …) likewise survive a state change untouched.

### Projects and descriptions

A project (`project:x`) groups related work; a clarified task usually carries both a state tag and a project. The description is a **title** — one short line naming the outcome, ideally under 90 characters. Context, links and rationale go in **annotations**, not in the description.

### Sequenced tasks — the `[n/m]` prefix

When tasks must be done in order, prefix each description with its position: `[1/3]`, `[2/3]`. The prefix carries both position and chain length, so the list shows the order without opening anything, and the tasks sort into sequence. Renumber every member when a chain grows or shrinks. Give the whole chain a shared slug tag so it can be pulled out as a group.

### Recurring tasks are ticklers

A recurring task carries `+tick` and a **relative** `wait` on its *parent template*, not on the instance — Taskwarrior shifts each generated child's `wait` along with its `due`, so the offset holds forever:

```bash
task <parent-uuid> modify wait:due-12h +tick   # surfaces the morning of, not all week
task status:recurring                          # list the parent templates
```

Address the **instance** to change one occurrence, the **parent** to change the series.

## Gotchas the skills guard against

These are Taskwarrior behaviours, not plugin bugs. Every skill here already handles them; anything you write by hand needs to.

- **UUIDs, not ids.** Integer ids are relative and shift whenever a task is completed or deleted. Resolve to a UUID before any `modify` / `done` / `delete`.
- **UUID matching is prefix-based.** A full UUID or a *leading* run resolves; a last-4 **suffix** does not (`task 85dc modify …` → "No tasks specified"). The last-4 is a display label only.
- **Free text shaped like `attr:value` is parsed as an attribute.** `annotate "project:x is where this goes"` sets the project and creates no annotation, with no error. Put user text after a `--` separator, after any real attribute arguments: `task add project:x -- 'text with project:y inside'`. Quoting that breaks mid-note is the same bug's nastiest form — prefer single quotes around text containing double quotes.
- **Dashed tags don't attach.** `+ABC-123` on `add`/`modify` is appended to the *description* instead of becoming a tag. Set the complete set via `tags:` afterwards and verify with `task _get <uuid>.tags` — the failure mode is silent.
- **A `next` report may already exist.** `/task:setup` detects the conflict before overwriting; the GTD definition filters to `status:pending limit:page (+next)`, which means a started task without `+next` is invisible to a bare `task`. Surface those with `task +ACTIVE rc.report.next.filter:`.
- **Recurring tasks prompt on the bare CLI.** *"Modify all pending recurrences?"* is not covered by `rc.confirmation=off`; pass `rc.recurrence.confirmation=no` or answer it. An unanswered prompt wedges the process holding the store lock.

## Configuration

There is none to do. The command is `task` and the store is whatever `task` resolves — Taskwarrior's own `~/.taskrc` and the `data.location` it names, or `TASKRC`/`TASKDATA` when those are set in the environment. The plugin reads no variables of its own and creates no alias.

That is the point rather than a limitation: a store reachable only through a wrapper is a store the plugin, the shell and the app can each resolve differently. Keeping to Taskwarrior's own configuration means there is one answer and every surface already knows it. If you want the store somewhere else, tell Taskwarrior once — `data.location` in `.taskrc`, or `TASKRC`/`TASKDATA` exported in your shell — and the CLI, the skills, the task-manager app and its MCP all follow.

A personal `claude-tasks`-style alias is fine to keep; it is a typing shortcut, and the plugin neither needs nor looks for it.

## MCP or CLI

The skills work with no MCP server present — the `task` recipes are the baseline. Where the `tasks` MCP server from [`@galileopy/task-manager`](https://github.com/galileopy/task-manager) is available, the mutating skills prefer its actions, because they pass free text after a `--` separator and set `rc.recurrence.confirmation=no`: the two traps below are structurally impossible through that path. Both surfaces drive the same `task` binary over the same store, so mixing them within a session is fine.

## Permissions

The skills shell out to the task binary. To avoid a prompt per call, allow it once in `settings.json`:

```json
{
  "permissions": {
    "allow": ["Bash(task:*)"]
  }
}
```

Add `Bash(process-inbox:*)` if you use the deterministic clarify script, and the `mcp__tasks__*` actions you want pre-approved if you run the MCP server.
