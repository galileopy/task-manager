# Phase F3 — Modal specs (inbox clarify, ready) + E6 regression tests

## Common context

Identical to `phase-F1.md` → "Common context". The harness and F1–F2 specs
exist and are green.

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test -f prompts/state/e2e-suite/phase-F2.done
test ! -f prompts/state/e2e-suite/phase-F3.done
pnpm exec playwright test --config e2e/playwright.config.mjs   # green before you start
```

Read `Inbox.elm`, `Ready.elm`, and the three E6 fix commits
(`git show 1f14c97 38fad49 0a06d20 --stat` then the diffs) — the regression
tests below must pin exactly those behaviors.

## WORK — three slices

- **F3a `e2e/specs/inbox.spec.mjs`** — seed inbox items; clarify modal: open,
  walk each terminal outcome once (→ next, → someday, → tickler with a date,
  → project assignment), each with dual assertion (item leaves inbox UI + API;
  lands in the target list API); Drop an item. Minimum 6 tests.
- **F3b `e2e/specs/ready.spec.mjs`** — filter bar filters the seeded set
  (read-only assertions); edit modal: open, change a field, Save → PATCH
  persisted (API detail shows new value; modal closed; row updated); row
  Complete and Drop. Minimum 5 tests.
- **F3c `e2e/specs/regressions.spec.mjs`** — three named tests pinning the E6
  bugs so they can never silently return:
  1. `modal survives inner clicks` — open the inbox clarify modal, click
     several places INSIDE the modal content (labels, inputs, empty padding),
     assert the modal is still open; then submit and assert the write landed
     (pins 1f14c97).
  2. `dashboard tick form is submittable` — on the dashboard, open the tick
     inline form, fill the date, submit via the visible button (not Enter),
     assert the API shows the tick (pins 38fad49).
  3. `projects Open-project link carries ?project=` — seed a project task,
     go to projects page, click "Open project", assert the detail page loads
     that project's tasks (no "Missing project id"), and the URL contains
     `project=` (pins 0a06d20).
  Exactly 3 tests, named so failures read as regressions.

## ACCEPTANCE COMMANDS

```bash
cd ~/repos/tasks/workspace
pnpm exec playwright test --config e2e/playwright.config.mjs   # green, full suite
pnpm exec playwright test --config e2e/playwright.config.mjs e2e/specs/regressions.spec.mjs --list  # 3 tests
grep -rn '1024' e2e/                                           # no output
git status --porcelain                                         # empty
```
Minimum test count added this phase: 14 (6+5+3).

## POST-RUN CHECK / report / Fail-stop

Same shape as F1: `phase-F3.done` / `phase-F3.FAILED`, report
`PHASE F3 RESULT: PASS|FAIL — ...`.
