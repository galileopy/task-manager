# Phase F2 — List-page specs (tickler, today, someday, waiting)

## Common context

Identical to `phase-F1.md` → "Common context". Re-read it there. Additionally:
the harness from F1 exists — use `e2e/helpers/store.mjs` seeds/asserts; extend
the helpers file only if a genuinely new shape is needed (say so in report).

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test -f prompts/state/e2e-suite/phase-F1.done
test ! -f prompts/state/e2e-suite/phase-F2.done
pnpm exec playwright test --config e2e/playwright.config.mjs   # green before you start
```

Read the four Elm modules (`Tickler.elm`, `Today.elm`, `Someday.elm`,
`Waiting.elm`) and `TaskList.elm` to learn the exact row actions, labels, and
DOM shape — the code is the spec. Cross-check expected behaviors against
`prompts/state/elm-migration/phase-E6.done` (the manual smoke checklist).

## WORK — four slices (one spec file + commit each)

- **F2a `e2e/specs/tickler.spec.mjs`** — seed tickler items; test: page lists
  them with "Returns <date>" labels; "Activate now" moves the task out of
  tickler (UI gone + API: deferUntil cleared / appears in the right list);
  Done completes (UI gone + API); Drop deletes (UI gone + API).
- **F2b `e2e/specs/today.spec.mjs`** — seed per its sections; test: Done,
  Drop, move → Someday (task appears in someday API list), move → Waiting via
  the inline "waiting on whom?" input (blocker value persisted — assert via
  API export/detail).
- **F2c `e2e/specs/someday.spec.mjs`** — promote/activate (lands in next),
  Done, Drop; empty-state text when store has no someday items.
- **F2d `e2e/specs/waiting.spec.mjs`** — Done; move → Next; the waiting rows
  show their blocker.

Every write test: dual assertion. Every spec: at least one "list renders
seeded items" read test + the write tests. Minimum 14 tests across the four
files.

## ACCEPTANCE COMMANDS

```bash
cd ~/repos/tasks/workspace
pnpm exec playwright test --config e2e/playwright.config.mjs   # green (incl. F1 specs)
grep -rn '1024' e2e/                                           # no output
ls e2e/specs/tickler.spec.mjs e2e/specs/today.spec.mjs e2e/specs/someday.spec.mjs e2e/specs/waiting.spec.mjs
git status --porcelain                                         # empty
```
Minimum test count added this phase: 14.

## POST-RUN CHECK / report / Fail-stop

Same shape as F1: write `phase-F2.done` (SHAs, per-file test counts, fixmes,
`RESULT: PASS`), report `PHASE F2 RESULT: PASS — <SHAs>, tests: <n>`.
Fail-stop identical to F1 (state file `phase-F2.FAILED`).
