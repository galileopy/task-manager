# Phase G2 — `TaskList.program`: list-page program factory

## Common context

Identical to `phase-G1.md` → "Common context" (and PLAN.md invariants).

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test -f prompts/state/elm-refactor/phase-G1.done
test ! -f prompts/state/elm-refactor/phase-G2.done
pnpm test:e2e 2>&1 | tail -1                  # 53 passed before you start
wc -l elm-spike/src/Tickler.elm elm-spike/src/Someday.elm elm-spike/src/Waiting.elm elm-spike/src/Today.elm elm-spike/src/TaskList.elm
```

Read all four page modules + `TaskList.elm`. Identify exactly what the simple
wrappers repeat: init/fetch/update-reload plumbing/Browser.element wiring.

## WORK — two slices

### G2a — the factory
Add `TaskList.program : PageConfig -> Program () Model Msg` (name/shape per
what the call sites need — the code is the spec), absorbing: the fetch cmd
from an `endpoint` + decoder, SetTasks/SetFailed mapping, the reload-on-Out
loop, and Browser.element wiring. Keep `TaskList.Config` (the view config) as
is or fold it into PageConfig — whichever leaves call sites smallest.
Compile-check via one page. Commit `elm: TaskList.program factory`.

### G2b — collapse the simple pages
Rewrite Tickler, Someday, Waiting onto the factory — each should reduce to
imports + config + `main = TaskList.program config`. Today: refactor onto it
ONLY if its section grouping fits without forcing the factory to grow special
cases; otherwise leave Today as is and say so (deleting real duplication, not
maximal abstraction). Recompile all touched outputs. `pnpm test:e2e` → 53/53.
Report before/after line counts. Commit `elm: list pages onto TaskList.program`.

## ACCEPTANCE COMMANDS

```bash
cd ~/repos/tasks/workspace
pnpm test:e2e 2>&1 | tail -1                  # 53 passed
git status --porcelain                        # empty
git diff HEAD~2..HEAD --stat -- e2e/ server/ app/base.js app/tailwind.src.css  # empty
wc -l elm-spike/src/Tickler.elm elm-spike/src/Someday.elm elm-spike/src/Waiting.elm elm-spike/src/Today.elm elm-spike/src/TaskList.elm
```

## POST-RUN CHECK / report / Fail-stop

Same shape as G1: `phase-G2.done` / `phase-G2.FAILED`, report
`PHASE G2 RESULT: PASS|FAIL — <SHAs>, iters, lines <before>-><after>`.
