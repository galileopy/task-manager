# Phase E2 — Simple list pages: Today, Someday, Waiting, Ready

## Common context (identical in every phase — read once, obey always)

- Repo: `~/repos/tasks/workspace`, branch `elm-spike` (verify; never switch).
- You are unattended. Uncovered situation → FAIL per Fail-stop; don't improvise.
- Elm sources: `elm-spike/src/`. Compile (npx does NOT work):
  ```bash
  cd ~/repos/tasks/workspace/elm-spike
  ELM=$(find ../node_modules/.pnpm/elm* -name elm -type f -path '*bin*' | head -1)
  "$ELM" make src/<Module>.elm --optimize --output=../app/<page>-elm.js
  ```
- Host-page pattern: `app/tickler-elm.html`. Shared modules from E1:
  `Api.elm`, `Ui.elm`, `Dates.elm` — use them; do not duplicate decoders.
- The API on :1024 serves REAL task data. GET freely; **never POST/PATCH/
  DELETE; never click write-action buttons.** Ship write code unexercised.
- NEVER restart the launchd service on :1024.
- **Count compile-fix iterations per slice; report honestly.**
- Per slice: one commit `elm: <slice>` + ledger line in
  `prompts/state/elm-migration/LEDGER.md`.

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test -f elm-spike/src/Api.elm                 # E1 complete
test -f prompts/state/elm-migration/phase-E1.done
test ! -f prompts/state/elm-migration/phase-E2.done
```

## WORK — four slices, one page each (E2a today, E2b someday, E2c waiting, E2d ready)

For each page P in {today, someday, waiting, ready}:

1. Read `app/P.html` + `app/views/P.js` fully. Note its API path, row-action
   preset (`ROW_ACTIONS.*` in base.js), and any page-specific rendering
   (ready has inline Done/Drop and grouping; today has sections).
2. Write `elm-spike/src/<P capitalized>.elm` using Api/Ui/Dates. Match the
   JS page's markup classes exactly (Tailwind app.css styles them).
3. Host page `app/P-elm.html` per the pattern (title suffixed "(Elm spike)",
   aside callout links the JS version).
4. Compile to `app/P-elm.js`; render-check `http://localhost:1024/P-elm.html`
   (real data or correct empty-state, console clean).
5. Commit + ledger.

## POST-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git status --porcelain    # empty
ls elm-spike/src/Today.elm elm-spike/src/Someday.elm elm-spike/src/Waiting.elm elm-spike/src/Ready.elm
git log --oneline -6      # 4 new "elm:" commits
```
Playwright: all four `-elm.html` pages render, console clean. Write
`prompts/state/elm-migration/phase-E2.done` (SHAs, iteration counts,
`RESULT: PASS`); report `PHASE E2 RESULT: PASS — <SHAs>, iters: <a,b,c,d>`.

## Fail-stop

`git checkout -- .` (failing slice only), write
`prompts/state/elm-migration/phase-E2.FAILED`, report
`PHASE E2 RESULT: FAIL — <reason>`. No `.done`.
