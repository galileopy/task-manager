# Phase E2.5 — Extract the shared list-page skeleton (TaskList.elm)

## Common context (identical in every phase — read once, obey always)

- Repo: `~/repos/tasks/workspace`, branch `elm-spike` (verify; never switch).
- You are unattended. Uncovered situation → FAIL per Fail-stop; don't improvise.
- Elm sources: `elm-spike/src/`. Compile (npx does NOT work):
  ```bash
  cd ~/repos/tasks/workspace/elm-spike
  ELM=$(find ../node_modules/.pnpm/elm* -name elm -type f -path '*bin*' | head -1)
  "$ELM" make src/<Module>.elm --optimize --output=../app/<page>-elm.js
  ```
- The API on :1024 serves REAL task data. GET freely; **never POST/PATCH/
  DELETE; never click write-action buttons.** Row-action code ships unexercised.
- NEVER restart the launchd service on :1024.
- **Count compile-fix iterations per slice; report honestly.**
- Per slice: one commit `elm: <slice>` + ledger line in
  `prompts/state/elm-migration/LEDGER.md`.

## Why this phase exists

After E2, five list pages (Tickler, Today, Someday, Waiting, Ready) each
duplicate the same skeleton: the `Loading | Loaded {tasks, busyId, error} |
Failed` model, `markBusy`/`markError`, the fetch→reload loop, and the
move-action wiring (RunMove / ToggleWaiting with inline blocker input).
Someday and Waiting are ~50% line-identical. Extract it ONCE before E3 copies
it five more times.

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test -f prompts/state/elm-migration/phase-E2.done
test ! -f prompts/state/elm-migration/phase-E2.5.done
```

## WORK — two slices

### E2.5a — `TaskList.elm`
Read all five list modules first and identify the exact common shape. Design
`src/TaskList.elm` as an embeddable component (own `Model`, `Msg`, `init`,
`update`, `view`; the page maps its Msg via `Html.map` / `Cmd.map`),
configured by a `Config` record along these lines (adapt to what the five
pages actually need — the code is the spec):

- `endpoint : String`
- `actions : Task -> List RowAction` (the per-row action set; covers the
  ROW_ACTIONS presets incl. per-status filtering and the danger flag)
- `viewRow` customization where a page's row layout differs (title line,
  right-hand label) while meta/actions stay shared
- the shared behaviors: busy-disable per row, error banner, empty-state text,
  reload-after-action, the inline "waiting on whom?" blocker input

Keep it pragmatic: if a behavior exists in only ONE page (e.g. Ready's edit
modal, Today's section grouping), it stays in that page — do NOT force it
into the component. The goal is deleting real duplication, not maximal
abstraction. Compile-check via a scratch build. Commit.

### E2.5b — Refactor the five pages onto TaskList
Rewrite Tickler, Today, Someday, Waiting, Ready to embed TaskList (Today
embeds up to three configured instances if that is cleaner; Ready keeps its
filter bar + edit modal locally and feeds filtered tasks in — if TaskList
needs a `setTasks`/external-data mode for that, add it deliberately).
Recompile all five outputs to `../app/<page>-elm.js`. Render-check all five
`-elm.html` pages (real data, console clean; open/close Ready's edit modal
only — no writes). Expect each page to shrink substantially; report
before/after line counts per page. Commit.

## POST-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git status --porcelain     # empty
test -f elm-spike/src/TaskList.elm
grep -c 'import TaskList' elm-spike/src/Tickler.elm elm-spike/src/Today.elm elm-spike/src/Someday.elm elm-spike/src/Waiting.elm elm-spike/src/Ready.elm  # 1 each
git log --oneline -4       # 2 new "elm:" commits
wc -l elm-spike/src/*.elm  # include in report
```
Playwright: five `-elm.html` pages render real data, console clean. Write
`prompts/state/elm-migration/phase-E2.5.done` (SHAs, iteration counts,
before/after line table, `RESULT: PASS`); report
`PHASE E2.5 RESULT: PASS — <SHAs>, iters: <a,b>, lines: <table>`.

## Fail-stop

`git checkout -- .` (failing slice only), write
`prompts/state/elm-migration/phase-E2.5.FAILED`, report
`PHASE E2.5 RESULT: FAIL — <reason>`. No `.done`.
