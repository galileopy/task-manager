# Task Manager — Implementation Prompt

You are implementing the app described in `./requirements/`. The requirements are the source of truth for **what** to build, **how** to build it (stack, API shape, persistence, frontend conventions), and what "done" means. Read them before writing code.

Read `./meta.json` first — it contains your `agent_name` and the `port` your app must listen on.

## Inputs

- `./requirements/01-overview.md` — product overview.
- `./requirements/02-requirements.md` — functional requirements (FRs) and acceptance criteria.
- `./requirements/03-tech-stack.md` — tech stack decisions.
- `./requirements/04-implementation.md` — implementation guidelines.
- `./requirements/design.md` — design system. Match tokens and primitives verbatim.

## Working rules

- **Use only the tools shipped by default with your agent/CLI.** No user-installed skills, custom slash commands, third-party MCP servers, or plugins.
- **Commit at milestones**, not in one final lump. One-line commit messages.
- **Soft time cap: 90 minutes.** You declare when you're done; the human will only intervene at 90 min.
- **Do not copy code verbatim from the requirements.** Treat them as a behavioral and visual reference.

## Required artifacts at the root of this folder

- The app itself (entry, server, frontend, package manifest — shapes determined by the requirements).
- `start.sh` — installs deps and launches the app on the port from `meta.json`. Running `./start.sh` should leave the app reachable in a browser and print the URL to stdout. Handle install + run, or document prerequisites in a comment at the top.
- `DECISIONS.txt` — append-only log. One line per non-trivial decision:
  `<ISO8601> | <decision> | alt: <not picked> | because: <reason>`
  Log: library picks, spec-ambiguity resolutions, stack deviations, scope cuts. Skip cosmetic choices.
- `report.md` — final self-report (schema below).

## Tracking

- **First action on startup:** `./track.sh start`
- **Last action before terminating** (for any reason — done, time cap, or blocked): `./track.sh end <completed|time_cap|blocked>`, then stop.

## Interruptions

Classify each interruption in your final `report.md`:

- **clarification** — you asked the human about genuine spec ambiguity.
- **permission** — you asked to confirm a destructive, irreversible, or expensive action.
- **unblock** — tool or environment failure the human had to fix.
- **course_correction** — human interrupted unprompted to redirect you.

## report.md schema

Write this at the end, after running `./track.sh end`:

```
agent_name: <from meta.json>
model: <e.g. claude-opus-4-7, gpt-5, ...>
plan: <basic | free | pro>
tools_available:
  - <list>
notable_limits:
  - <list>
self_assessed_completion_pct: <0-100>
requirements_skipped:
  - <id or short description>
blockers:
  - <what stopped you, if anything>
interruptions:
  clarification: <count>
  permission: <count>
  unblock: <count>
  course_correction: <count>
notes: <optional free-form>
```

(`start.txt` and `end.txt` are written by `track.sh` — leave them alone.)

## Definition of done

- Every acceptance criterion in `requirements/02-requirements.md` is met or explicitly listed in `requirements_skipped`.
- Visuals match `requirements/design.md`.
- `./start.sh` brings the app up on the port from `meta.json` with no console errors and no unhandled API errors.
- Data persists across server restarts.

Start by reading every file in `requirements/` end-to-end before touching code.
