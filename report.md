agent_name: coder_a
model: claude-opus-4-7
plan: pro
tools_available:
  - Bash
  - Read
  - Write
  - Edit
  - (TaskCreate / TaskUpdate / Agent / WebFetch / etc. were available but not used)
notable_limits:
  - No browser available in the environment; UI verified only via HTTP probes against static pages + curl against the API, not visual inspection.
  - First `pnpm install` ignored native build scripts by default in pnpm 10; required adding `pnpm.onlyBuiltDependencies` so `start.sh` works on a clean clone.
self_assessed_completion_pct: 95
requirements_skipped:
  - FR-006 — task edit is reachable via the generic PATCH endpoint, but there is no dedicated UI form for editing arbitrary task fields beyond what the clarify/defer modals expose. Edits via API are fully audited (task_edited events with before/after payloads).
  - FR-014 — context reorder UI is not implemented (sort_order can be set via API/PATCH, but the settings page only exposes add/archive/restore).
  - Server doesn't auto-open the browser; URL is printed to stdout instead.
blockers:
  - None.
interruptions:
  clarification: 0
  permission: 0
  unblock: 0
  course_correction: 1
notes: |
  Stack: NestJS + better-sqlite3 (raw SQL migration applied on boot), vanilla ES modules + plain HTML on the frontend, no build step for the client. RFC 7807 problem+json error filter. `owner_id="local"` on every row + every read query.

  All 17 functional requirements have working API coverage with event-log entries. The 11 UI views in the spec (capture, inbox, today, ready/engage, projects, project detail, waiting, someday, tickler, weekly review, settings) are all present, share `app.css` component rules + `assets/index.css` design tokens, and link through the `Cmd+./Ctrl+.` command palette.

  Verified end-to-end:
  - Capture → inbox count
  - Empty title → 400 problem+json
  - Clarify → next + context + energy + time
  - Engage filter (context, max_energy, max_minutes) — tasks with no context/energy/time pass through any filter as spec requires
  - Two-minute "do it now" shortcut completes inline during clarify
  - Waiting status requires waiting_on (rejected without it)
  - Stuck-project flag (active project, zero next actions) lights up on the projects list and weekly review
  - Event log captures created / clarified / task_edited / completed
  - Persistence: stopping and restarting the server preserves data via SQLite at `~/.local/share/task-ui/db.sqlite` (override with `DB_PATH`)

  Tracked in DECISIONS.txt: pnpm, migrate-on-boot vs drizzle-kit, native crypto.randomUUID(), static-vs-param controller ordering, settings as kv table, localStorage for review wizard step.
