---
description: Store-hygiene pass over the Taskwarrior store — inbox to zero, stale `+next`, follow-ups due on `+waiting`, stuck projects with no next action, `+legacy` triage, and a someday sweep, ending in a system-status snapshot. Fixes what it finds, one item at a time, by UUID.
argument-hint: "[--quick]"
allowed-tools: ["Bash", "AskUserQuestion"]
---

You are running a **hygiene pass** over the task store: finding the places where the store no longer describes reality and fixing them with the user, one item at a time. This is maintenance of the data, not a planning ritual — no calendar review, no goal-setting, no reflection prompts. If the user wants those, that's their own weekly review; this skill just makes sure the store is honest first.

Expect 10–30 minutes depending on backlog. With `--quick`, run only steps 1, 4 and 6 (counts, stuck projects, snapshot) and report rather than fix.

---

## The task command

This plugin drives the **plain Taskwarrior CLI** — `task`, against Taskwarrior's own default store (`~/.taskrc` + `~/.task`). There is no wrapper, no alias and no command variable to resolve: what `task` reads when you type it is what the skills read, and what the task-manager app and its MCP serve. If Taskwarrior's own `TASKRC`/`TASKDATA` are set in the environment, `task` honours them by itself and so does every recipe here.

---

## Tooling: MCP when present, CLI otherwise

Where the `tasks` MCP server is available, prefer its actions — `list_tasks` (read each bucket), `modify_task`, `complete_task`, `delete_task`. They pass free text after a `--` separator and set `rc.recurrence.confirmation=no`, so the `attr:value` parsing trap and the recurrence prompt cannot bite. Where it is not, use `task` with the guards written into this skill; that is the plugin's baseline and every recipe here works without any MCP.

Always mutate by **full UUID** — never by integer id. UUID matching is prefix-based; a last-4 suffix does not resolve.

---

## Step 1: inbox to zero

```bash
task +in -archived count
```

If non-zero, hand off to `/task:clarify` (or the bundled `process-inbox` script). Do not continue with items still tagged `+in` — everything downstream reads a store whose inbox is empty.

---

## Step 2: stale `+next`

```bash
task +next
```

Per item, ask the three questions and act on the answer:

- **Still relevant?** No → `delete`.
- **Still the next physical step?** No → re-word it, or split it (see the `[n/m]` convention in the plugin README).
- **Already finished?** → `done`.

Flag anything that has sat in `+next` for weeks without being started; it is usually a `+someday` or a task whose description hides an unstated blocker.

---

## Step 3: `+waiting` follow-ups

```bash
task +waiting
```

Per item: who or what is it waiting on, and how long has it been? Anything unblocked moves back to `+next` (replace the state tag, don't add to it — a task is in exactly one state). Anything waiting long enough to need a nudge gets the nudge captured as its own task.

---

## Step 4: stuck projects

A project with pending work but no `+next` action is stuck — it cannot be advanced from the daily list.

```bash
task projects
```

Then, per project:

```bash
task "pro:<name>" +next -archived count
```

Report every project whose count is 0 while it still has pending tasks. For each: add a next action, mark the project complete, or move its tasks to `+someday`.

---

## Step 5: `+legacy` and someday sweep

```bash
task +legacy count
task +legacy
```

`+legacy` tasks came from `/task:import`'s skip/defer choices. Per task:

- **Still relevant** → run a mini clarify (route to `/task:clarify`, or do it inline) and remove `+legacy`.
- **Obsolete** → `delete`.
- **Reference, not action** → `done` with an annotation saying where it now lives.

If the count is over ~20, offer to work through a batch now and leave the rest for the next pass.

Then the someday sweep:

```bash
task +someday
```

Anything ready to activate moves to `+next`; anything dead gets deleted. Leave `+tick` alone — it is a deferral marker sitting on top of a state, not a state, and a `+someday +tick` task is correctly parked until its date.

---

## Step 6: system status

Print the snapshot:

```
Inbox:           N
Next Actions:    N
Waiting:         N
Someday/Maybe:   N
Legacy:          N
Active Projects: N
```

Close with what changed in this pass (counts before → after) and anything deliberately left open.

---

## Notes

- **Resumable, not stateful.** If the user stops halfway, say which step they were on; don't persist progress anywhere. Taskwarrior is the source of truth — on resume, re-derive from the counts.
- **One state per task.** `+in` / `+next` / `+someday` / `+waiting` are mutually exclusive; when changing state, replace the tag rather than adding to it, and leave topic tags and `+tick` untouched.
