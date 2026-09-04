---
description: Capture, add, and complete Taskwarrior tasks. `capture` is the friction-free GTD inbox dump (no project, no questions); `add` validates the project name with fuzzy-match; `done` resolves to UUID before any modify. Looking a task up is `/task:check`.
argument-hint: "<capture|add|done> [details]"
allowed-tools: ["Bash", "AskUserQuestion"]
---

You write tasks into Taskwarrior. Always use the resolved task command — never hardcode `task` or `claude-tasks`.

**Argument received:** `$ARGUMENTS`

Route to the correct action:
- Starts with `capture` (or `in`) → **Capture to inbox** (fast path)
- Starts with `add` → **Add a task** (with project validation)
- Starts with `done` → **Mark a task done**
- Starts with `search`, `check`, or `find` → not this skill; hand off to `/task:check`
- Empty or unrecognised → ask: "Capture to inbox, add a task, or mark one done?"

---

## The task command

This plugin drives the **plain Taskwarrior CLI** — `task`, against Taskwarrior's own default store (`~/.taskrc` + `~/.task`). There is no wrapper, no alias and no command variable to resolve: what `task` reads when you type it is what the skills read, and what the task-manager app and its MCP serve. If Taskwarrior's own `TASKRC`/`TASKDATA` are set in the environment, `task` honours them by itself and so does every recipe here.

---

## Tooling: MCP when present, CLI otherwise

Where the `tasks` MCP server is available, prefer its actions — `capture_task` / `add_task` (create), `annotate_task` (context), `complete_task` (done). They pass free text after a `--` separator and set `rc.recurrence.confirmation=no`, so the `attr:value` parsing trap and the recurrence prompt cannot bite. Where it is not, use `task` with the guards written into this skill; that is the plugin's baseline and every recipe here works without any MCP.

---

## CRITICAL: always use UUIDs

Never reference a task by integer ID — ids are relative and shift whenever a task is completed or deleted. Resolve to the full UUID before any `modify`, `done`, or `delete`. UUID matching is **prefix-based**: a leading run resolves, a last-4 suffix does not (it is a display label only). Use `_uuids` to get UUIDs:

```bash
task +in limit:1 _uuids | head -1
```

---

## CRITICAL: free text goes after `--`

Taskwarrior lexes any argument shaped `project:x` as an **attribute**, even inside text plainly meant as prose. It applies the attribute, drops the word from the description, and reports no error. So pass user text after a `--` separator, with any real attribute arguments before it:

```bash
task add project:x -- 'a description with "quotes" and project:y inside'
```

The same trap bites annotations. Prefer single quotes when the text itself contains double quotes.

Dashed tags (`+ABC-123`) are a related quirk: on both `add` and `modify` they are appended to the description instead of attaching. Set the **complete** tag set via the `tags:` attribute after creation and verify the readback:

```bash
task <uuid> modify tags:reviews,ABC-123   # tags: REPLACES, it does not append
task _get <uuid>.tags                      # confirm — the failure mode is silent
```

---

## Action: capture

The whole point is **friction-free**. No project, no fuzzy-match, no clarifying questions. Just dump it into the inbox.

### Step 1: Get the description

If the user supplied text after `capture` (or `in`), use it verbatim. If they supplied multiple items separated by `;` or newlines, treat each as a separate capture — don't ask, just split.

If no text was supplied, ask once: "What do you want to capture?"

### Step 2: Add with `+in`

For each item:

```bash
task add +in -- "<description>"
```

Keep the description a **title**: one short line naming the outcome. Context, links, and rationale go in annotations afterwards, not in the description.

### Step 3: Confirm minimally

Report: "Captured N item(s) to inbox." No further prompts. The user clarifies later via `/task:clarify`.

---

## Action: add

Add a task with project validation — for explicit task creation outside the GTD inbox flow, when the project and tags are already known.

### Step 1: Parse the request

Extract from the user's message (or `$ARGUMENTS`):
- **Description** — what the task is
- **Project** — the `project:name` value if provided
- **Other attributes** — tags, priority, due date

If no description is clear, ask the user for it.

### Step 2: Check existing projects

```bash
task projects
```

### Step 3: Validate the project name

If the user specified a project:

1. **Exact match** — proceed to step 4.
2. **No exact match** — look for similar names:
   - Edit distance (transpositions, missing/extra letters; e.g. `coplito` → `copilot`)
   - Prefix/suffix (`insights` could be `insights-copilot`)
   - Case differences
3. If a similar project is found, ask via `AskUserQuestion`:
   > "Did you mean `<similar-project>`? (found `<user-input>` — no exact match)"
   - "Yes, use `<similar-project>`"
   - "No, create new project `<user-input>`"
4. Multiple similar matches → list all + "None of these, create new".
5. No similar match and the input looks plausible → proceed without asking.

### Step 4: Create the task

```bash
task add project:<project> [priority:H|M|L] [due:<date>] -- "<description>"
```

Plain (undashed) tags attach fine with `+tag` at `add` time; a **dashed** tag needs the `tags:` set-replacement from the free-text section above.

Then resolve the new task's UUID:

```bash
task project:<project> _uuids | head -1
```

(Or filter by description match if the project is large.)

### Step 5: Confirm

Report:
- Short UUID (leading 8 chars) as the label
- Description
- Project
- Any other attributes set

---

## Action: done

Mark a task complete.

### Step 1: Identify the task

The user may reference by short UUID, UUID prefix, description keyword, or integer ID — **resolve an integer to its UUID immediately**, never operate on it. For anything that needs a search to resolve, use `/task:check` and carry its full UUID back here.

### Step 2: Show before doing

```bash
task <uuid>
```

Display description and project so the user can confirm.

### Step 3: Mark done

```bash
task <uuid> done
```

On a **recurring** task the bare CLI still prompts *"modify all pending recurrences?"* — `rc.confirmation=off` does not cover it. Answer it, or pass `rc.recurrence.confirmation=no`. An unanswered prompt wedges the process holding the store lock.

### Step 4: Confirm

Report: `Done — <short-uuid>: <description>`
