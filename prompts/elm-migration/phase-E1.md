# Phase E1 — Shared foundation (Api / Ui / Dates), refactor the two spikes

## Common context (identical in every phase — read once, obey always)

- Repo: `~/repos/tasks/workspace`, branch `elm-spike` (verify; never switch).
- You are unattended. Uncovered situation → FAIL per Fail-stop; don't improvise.
- Elm sources: `elm-spike/src/`. Compile (npx does NOT work):
  ```bash
  cd ~/repos/tasks/workspace/elm-spike
  ELM=$(find ../node_modules/.pnpm/elm* -name elm -type f -path '*bin*' | head -1)
  "$ELM" make src/<Module>.elm --optimize --output=../app/<page>-elm.js
  ```
- Host-page pattern: see `app/tickler-elm.html` (base.js `initPage()` keeps
  nav/theme/palette; Elm mounts into one div; querystring via flags when needed).
- The API on :1024 serves REAL task data. GET freely; **never POST/PATCH/
  DELETE; never click write-action buttons in the browser.** Ship write code
  unexercised.
- NEVER restart the launchd service on :1024.
- **Count your compile-fix iterations** (an `elm make` run that errors and
  forces a source fix = 1 iteration) per slice; report honestly — experiment data.
- Per slice: one commit `elm: <slice>` + ledger line
  `- <slice> · <sha> · iters:<n> · <notes>` in
  `prompts/state/elm-migration/LEDGER.md`.
- Playwright tools (`mcp__playwright-headless__*`) for render checks: real
  data visible, zero console errors (favicon 404 excepted).

## PRE-RUN CHECK (all pass or print `PRE-RUN FAIL: <reason>` and stop)

```bash
cd ~/repos/tasks/workspace
git branch --show-current            # elm-spike
git status --porcelain               # empty
test -f elm-spike/src/Tickler.elm && test -f elm-spike/src/Inbox.elm
test ! -f prompts/state/elm-migration/phase-E1.done
curl -sf http://localhost:1024/tickler-elm.html >/dev/null
```

## WORK — three slices

### E1a — `Api.elm`
Extract from Tickler.elm/Inbox.elm into `src/Api.elm`: the `Task` record type
+ decoder (superset of fields both pages use — align with the real payload:
`curl -s http://localhost:1024/api/v1/tasks/inbox`), URL builders, and shared
HTTP helpers (`getTasks : String -> ...`, `patchTask`, `postTask` with the
method/tracker boilerplate hidden). Keep page-specific Msg wiring in pages.

### E1b — `Dates.elm` + `Ui.elm`
`Dates.elm`: format ISO-8601 timestamps as "Jul 16, 2026" (the JS pages use
`Intl.DateTimeFormat` medium style). Add `rtfeldman/elm-iso8601-date-strings`
(`"$ELM" install rtfeldman/elm-iso8601-date-strings` answers y via
`yes |` if prompted) and map `Time.Month` to short names by hand. Use
`Time.utc` (the JS shows local, but tasks store dates at day granularity —
note the accepted approximation in a comment).
`Ui.elm`: metaFragments/metaTag, banner view, empty-state view, the
action-button row (busy-disable pattern), from the duplicated code in both pages.

### E1c — Refactor both spikes onto the shared modules
`Tickler.elm` and `Inbox.elm` import Api/Ui/Dates; delete their local
duplicates. Recompile BOTH outputs (`tickler-elm.js`, `inbox-elm.js`).
Render-check both pages: dates now display "Jul 16, 2026" style (not ISO),
data renders, modal still opens/closes (client-side only), console clean.

## POST-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git status --porcelain     # empty
grep -c 'import Api' elm-spike/src/Tickler.elm elm-spike/src/Inbox.elm  # 1 each
git log --oneline -5       # 3 new "elm:" commits
```
Write `prompts/state/elm-migration/phase-E1.done` (SHAs, iteration counts,
`RESULT: PASS`), commit it if tracked or leave untracked (state dir is
gitignored — still write it), report
`PHASE E1 RESULT: PASS — <SHAs>, iters: <a,b,c>`.

## Fail-stop

`git checkout -- .` (failing slice only; committed slices stand), write
`prompts/state/elm-migration/phase-E1.FAILED` (slice, command, output,
observation), report `PHASE E1 RESULT: FAIL — <reason>`. No `.done`.
