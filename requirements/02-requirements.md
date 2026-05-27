# Functional Requirements

Requirements are grouped into functional units below, followed by a Non-Functional Requirements section. Each requirement has a short description, an EARS-form requirement statement, and Gherkin-form acceptance criteria.

## Capture & Clarify

Get anything off your mind into a trusted inbox in one keystroke, then decide later — in a focused clarify step — whether it becomes a next action, something to wait on, a someday/maybe, or gets dropped.

### FR-001 — Capture task to inbox

The user can record a thought as a task with a single keystroke (Enter) and no required fields beyond a title. The capture surface is clutter-free — it shows only the input and an ephemeral confirmation, never a list of captured items. An inbox-count indicator tells the user how many items are awaiting clarification.

#### EARS

**When** the user submits the capture input with a non-empty title, **the system shall** create a task with `title` set, `status="inbox"`, no `project_id`, no `context`, and an auto-generated `id`.

**When** a capture is successfully recorded, **the system shall** show a transient "captured" confirmation that disappears on its own within a few seconds without further user action.

**The capture surface shall** never list previously captured items; only the most recent capture's transient confirmation (if any) and the inbox-count indicator are visible.

**If** the submitted title is empty or whitespace, **then the system shall** reject the request and not create a task.

#### Gherkin AC

```gherkin
Scenario: Capture creates an inbox item
  Given the capture view is open
  When the user types "buy milk" and presses Enter
  Then a task with title "buy milk" and status "inbox" exists
  And a transient "captured" confirmation appears on the capture surface
  And the confirmation disappears within a few seconds without user action

Scenario: Capture surface stays clutter-free
  Given the inbox already contains 5 captured items
  When the user opens the capture view
  Then the capture surface shows only the input and the inbox-count indicator
  And no captured items are listed on the capture surface

Scenario: Inbox-count indicator reflects pending items
  Given the inbox contains 7 unclarified items
  When the user opens the capture view
  Then the inbox-count indicator shows "7"

Scenario: Empty title is rejected
  Given the capture view is open
  When the user presses Enter with an empty input
  Then no task is created
  And the input retains focus
```

### FR-002 — Clarify an inbox task

The user can convert an inbox task into a next action, a waiting item, someday/maybe, or drop it — in one modal, one submit. The clarify action records the outcome and optional project/context atomically. Context is optional; tasks with no context are visible in every context view.

**Decision:** Optional — Allow unscoped next actions; engage view shows them under @anywhere fallback.

#### EARS

**When** the user submits the clarify form for an inbox task, **the system shall** update the task with the chosen `status`, optional `project_id`, `context`, `energy`, `time_estimate_minutes`, and `waiting_on` in a single transaction.

**While** the chosen status is `waiting`, **the system shall** require a non-empty `waiting_on` value.

**If** the chosen status is `dropped`, **then the system shall** ignore project/context inputs and record a `dropped` event.

#### Gherkin AC

```gherkin
Scenario: Promote inbox task to next action
  Given an inbox task "buy milk" exists
  When the user clarifies it as status "next" with context "@errands"
  Then the task status becomes "next"
  And the task context becomes "@errands"
  And the task is no longer in the inbox list

Scenario: Waiting requires a blocker description
  Given an inbox task "ask Anna for feedback" exists
  When the user clarifies it as "waiting" with no waiting_on value
  Then the system rejects the submission with a validation error
  And the task remains in the inbox
```

## Task lifecycle

Move a clarified task through its life: complete it, drop it without losing the history, defer it until a future date, or edit any of its details. Every change leaves a trace in the event log so nothing disappears silently.

### FR-003 — Complete a task

Marks the item as done and records the completion date. The task disappears from active views and the change is recorded in the event log.

#### EARS

**When** the user completes a task, **the system shall** set `status="done"` and `done_at=now()` and emit a `completed` event.

**While** a task is in status `done`, **the system shall** exclude it from inbox, ready, waiting, someday, and project-active views.

#### Gherkin AC

```gherkin
Scenario: Complete a next action
  Given a task "send invoice" with status "next" exists
  When the user marks it done
  Then the task status is "done"
  And the task does not appear in the today or ready views
  And an event of type "completed" exists for the task
```

### FR-004 — Drop a task

Marks the task as dropped without deleting it, preserving history and event trail.

#### EARS

**When** the user drops a task, **the system shall** set `status="dropped"`, retain all other fields, and emit a `dropped` event.

#### Gherkin AC

```gherkin
Scenario: Drop a stale inbox task
  Given an inbox task "research foo" exists
  When the user drops it
  Then the task status is "dropped"
  And it does not appear in any active view
  And the task is still present when querying by id
```

### FR-005 — Defer a task (tickler)

Deferring a task hides it from active views until a chosen date; once due, it surfaces back in the inbox or its prior list. A tickler view lists all currently-deferred tasks with their defer dates.

**Decision:** Yes, always visible — A dedicated view listing all deferred tasks with their defer dates.

#### EARS

**When** the user sets `defer_until` on a task, **the system shall** persist the date and emit a `deferred` event.

**While** `defer_until > now()`, **the system shall** exclude the task from inbox, ready, waiting, and someday views.

**When** `defer_until <= now()`, **the system shall** re-include the task in views matching its current `status`.

#### Gherkin AC

```gherkin
Scenario: Defer a task one week
  Given a task "renew passport" with status "next" exists
  When the user defers it until 7 days from now
  Then the task does not appear in today or ready views
  And the task reappears once the defer date has passed
```

### FR-006 — Edit task details

The user can edit any non-id field on a task. Every edit produces an event with before/after payload.

#### EARS

**When** the user submits an edit to a task, **the system shall** persist the new values, update `updated_at`, and emit a `task_edited` event with before/after payloads of the changed fields.

#### Gherkin AC

```gherkin
Scenario: Edit a task's notes
  Given a task "draft email" exists with empty notes
  When the user edits the notes to "include Q3 numbers"
  Then the task's notes are "include Q3 numbers"
  And an event with before="" and after="include Q3 numbers" exists
```

## Projects

Group related tasks under a named project with an optional outcome statement, and walk it through active, on-hold, completed, or dropped states. Projects exist so the system can later tell you which ones have lost momentum.

### FR-007 — Create and manage projects

The user can create a project with a name and optional outcome statement, edit it, and change its status (active / on hold / completed / dropped).

#### EARS

**When** the user submits a new project with a non-empty name, **the system shall** create a project with `status="active"` and `review_cadence_days=7` by default.

**When** the user changes a project's status to `completed`, **the system shall** leave its tasks untouched and emit a `project_status_changed` event.

#### Gherkin AC

```gherkin
Scenario: Create a project with an outcome
  Given no project named "Renovate kitchen" exists
  When the user creates a project named "Renovate kitchen" with outcome "Kitchen usable by Sept 1"
  Then a project with that name and outcome exists with status "active"

Scenario: Mark a project complete
  Given a project "Renovate kitchen" with two next-action tasks exists
  When the user changes its status to "completed"
  Then the project status is "completed"
  And its tasks remain in their original status
```

## Engage & daily flow

Answer "what can I do right now?" — pick a context, declare your available time and energy, and see only the actions that fit. Small tasks can be knocked out on the spot via the two-minute prompt, and a daily check-in shows the day's posture at a glance.

### FR-008 — Engage — list ready actions by context, energy, time

A view that answers "what can I do right now," filtered by an active context plus available time and energy. Tasks with no context appear in every context view by default; the view can optionally exclude them.

#### EARS

**When** the user requests ready actions with optional `context`, `max_energy`, and `max_minutes`, **the system shall** return all tasks where `status="next"`, `defer_until` is null or in the past, and the task's `context` / `energy` / `time_estimate_minutes` satisfy the filters.

**Where** a task has no `energy` or `time_estimate_minutes`, **the system shall** treat the missing field as satisfying any filter (it is included).

#### Gherkin AC

```gherkin
Scenario: Engage with 15 minutes and low energy at @laptop
  Given the following "next" tasks at @laptop:
    | title          | energy | time_estimate_minutes |
    | reply Anna     | low    | 5                     |
    | refactor parser| high   | 60                    |
    | tidy inbox     | low    | 10                    |
  When the user requests ready actions with context="@laptop", max_energy="low", max_minutes=15
  Then the returned list contains "reply Anna" and "tidy inbox"
  And "refactor parser" is not in the list
```

### FR-009 — Two-minute rule prompt

During clarify, if the user estimates ≤2 minutes, the UI surfaces a "do it now" affordance encouraging immediate completion.

#### EARS

**While** the user is clarifying a task and `time_estimate_minutes <= 2`, **the system shall** display a "Do it now" action that, when clicked, marks the task done.

#### Gherkin AC

```gherkin
Scenario: Two-minute prompt appears
  Given an inbox task "reply to Marc" is being clarified
  When the user enters a time estimate of 2 minutes
  Then a "Do it now" button is visible
  And clicking it completes the task
```

### FR-010 — Daily check-in

A daily summary showing the inbox count, ready actions for the default context, and overdue tasks.

#### EARS

**When** the user opens the today view, **the system shall** return the count of inbox tasks, the list of ready tasks for the user's default context, and the list of tasks with `due_at < now()` and `status != "done"`.

#### Gherkin AC

```gherkin
Scenario: Today view shows the day's posture
  Given 4 inbox tasks
  And 2 "next" tasks at the default context
  And 1 task with due_at yesterday and status "next"
  When the user opens the today view
  Then the inbox count shown is 4
  And the ready list has 2 tasks
  And the overdue list has 1 task
```

## Review & detection

Run the weekly review — Get Clear, then Get Current — with the system surfacing what your eyes would miss: projects with no next action, items aging past sensible thresholds, and projects overdue for review.

### FR-011 — Weekly review wizard

A guided two-step flow: Get Clear (process inbox) and Get Current (review next, waiting, someday, and projects). Capturing new ideas is left to the user outside the wizard. Surfaces stuck projects and aging items. Step progress is preserved in the browser across reloads.

**Decision:** Yes, localStorage only — Survives reload but not machine-change; no schema addition.

#### EARS

**When** the user starts a weekly review, **the system shall** present the two-step flow and an aggregated report of: inbox count, stuck projects, tasks older than aging thresholds, and projects past their review cadence.

**When** the user marks a project as reviewed within the wizard, **the system shall** set its `last_reviewed_at` to `now()`.

#### Gherkin AC

```gherkin
Scenario: Weekly review surfaces stuck projects
  Given a project "Renovate kitchen" with status "active" and no next-action tasks
  When the user starts a weekly review
  Then the report lists "Renovate kitchen" as stuck

Scenario: Marking a project reviewed updates its timestamp
  Given a project last reviewed 14 days ago
  When the user marks it reviewed in the weekly wizard
  Then the project's last_reviewed_at is now
```

### FR-012 — Stuck-project detection

A project is "stuck" if its status is `active` and it has no task with `status="next"`. Visible on the projects list and in the weekly review report.

#### EARS

**While** a project has `status="active"` and zero associated tasks with `status="next"`, **the system shall** mark the project as stuck in any view that lists projects.

#### Gherkin AC

```gherkin
Scenario: Project becomes stuck when its only next action is completed
  Given a project "Renovate kitchen" with one task "call contractor" status "next"
  When the user completes "call contractor"
  Then the project "Renovate kitchen" is marked stuck in the projects list
```

### FR-013 — Aging items flags

The weekly review report flags items past age thresholds for inbox, waiting, and someday lists, plus projects not reviewed within their configured review cadence. Thresholds are user-configurable in settings.

**Decision:** User-configurable in settings — Adds a settings panel and a thresholds table.

#### EARS

**When** the weekly review report is generated, **the system shall** include sections listing inbox tasks older than the inbox-age threshold, waiting tasks older than the waiting-age threshold, someday tasks older than the someday-age threshold, and projects whose `last_reviewed_at` is older than their `review_cadence_days`.

#### Gherkin AC

```gherkin
Scenario: Aging waiting task surfaced
  Given a task with status "waiting" created 20 days ago
  When the user opens the weekly review report
  Then the aging-waiting list includes that task
```

## Configuration & infrastructure

Shape the workspace itself: maintain your context list, see a full audit trail of every change in the event log, and trust that your data is persisted and exportable on demand.

### FR-014 — Manage context list

The user can create, rename, reorder, and archive contexts (`@laptop`, `@calls`, ...). Archived contexts are kept on existing tasks but not offered in new clarify forms.

#### EARS

**When** the user creates a context with a unique label, **the system shall** persist it with the next available `sort_order`.

**If** the label is already in use by an active context for the same owner, **then the system shall** reject the request.

**When** the user archives a context, **the system shall** set `archived_at=now()` and exclude it from the clarify form's context options.

**While** a context is archived, **the system shall** still display it on any task that already references it.

#### Gherkin AC

```gherkin
Scenario: Archive a context retains existing assignments
  Given a context "@errands" with two tasks assigned to it
  When the user archives "@errands"
  Then "@errands" no longer appears in the clarify form
  And the two existing tasks still show their context as "@errands"
```

### FR-015 — Event log

Every state-changing operation (create, status change, edit, defer, complete, drop, project status change) writes an event with before/after payload.

#### EARS

**When** any state-changing operation succeeds, **the system shall** write an event row with `task_id` or `project_id`, `type`, JSON `payload`, and `at=now()` in the same transaction as the change.

#### Gherkin AC

```gherkin
Scenario: Editing a task produces an event
  Given a task with title "draft email"
  When the user changes the title to "draft email — Q3"
  Then exactly one event of type "task_edited" exists with before="draft email" and after="draft email — Q3"
```

### FR-016 — Persistence and backup

All state lives in a single local data file. Copying it produces a complete backup; restoring is a replacement.

#### EARS

**The system shall** persist all task, project, context, and event data to a single SQLite file at a user-configurable path (default `~/.local/share/<app>/db.sqlite`).

**If** the SQLite file is missing on startup, **then the system shall** create it and apply the schema migrations before serving requests.

#### Gherkin AC

```gherkin
Scenario: Fresh start on a clean machine
  Given the SQLite file does not exist
  When the application starts
  Then a new SQLite file is created at the default path
  And the application serves HTTP requests successfully
```

## Navigation

Every flow in the app is reachable through one global hotkey. No per-letter shortcuts to memorize; typed command names with autocomplete keep the surface stable as flows are added.

### FR-017 — Command palette

A single global hotkey — `Cmd+.` on macOS, `Ctrl+.` elsewhere — opens a command palette. The user types the name of a flow (capture, clarify, engage, today, weekly review, …) and selects from autocompleted suggestions. The palette is the only keyboard-driven navigation primitive; the app exposes no single-letter shortcuts.

#### EARS

**When** the user presses `Cmd+.` (macOS) or `Ctrl+.` (other platforms), **the system shall** open the command palette with focus in a single-line input that filters the command list by case-insensitive substring match.

**While** the palette is open, **the system shall** close it without action on `Escape`, and run the highlighted command on `Enter`.

**If** the typed input matches no command, **then the system shall** show "no matches" and keep the palette open.

#### Gherkin AC

```gherkin
Scenario: Open palette and run a command
  Given any view is open
  When the user presses Cmd+. (or Ctrl+.)
  Then the command palette appears with an empty input focused
  And typing "clar" shortlists "Clarify next inbox item"
  And pressing Enter starts the clarify flow

Scenario: Escape dismisses the palette
  Given the palette is open with input "engage"
  When the user presses Escape
  Then the palette closes
  And no flow is started

Scenario: Empty match shows feedback
  Given the palette is open
  When the user types "zzz"
  Then the palette shows "no matches"
  And the palette remains open
```

# Non-Functional Requirements

Non-functional requirements describe qualities of the system rather than features. Each carries a concrete, observable target.

### NFR-001 — Multi-user readiness via owner scoping (Extensibility)

All data and read paths are partitioned by owner from day one, so introducing user accounts later doesn't require schema migration or query rewrites. In single-user mode the owner is a fixed local identity; the user can't observe the partitioning directly, but they should never see another owner's data when auth is added.

**Target:** Every domain table carries an owner column; every read path applies an owner filter. Adding real authentication requires no schema changes and no edits to read-query signatures.

#### EARS

**The system shall** include `owner_id` on every row of every domain table.

**The system shall** filter all read queries by the current request's `owner_id`.

**While** auth is not configured (MVP), **the system shall** use the constant `"local"` as the request's `owner_id`.

#### Gherkin AC

```gherkin
Scenario: MVP owner is the local constant
  Given no auth configuration
  When the user captures a task
  Then the task's owner_id is "local"
  And listing tasks for owner "local" returns the new task
```
