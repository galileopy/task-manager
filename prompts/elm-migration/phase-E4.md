# Phase E4 — Dashboard (the hard page)

## Common context (identical in every phase — read once, obey always)

- Repo: `~/repos/tasks/workspace`, branch `elm-spike` (verify; never switch).
- You are unattended. Uncovered situation → FAIL per Fail-stop; don't improvise.
- Elm sources: `elm-spike/src/`. Compile (npx does NOT work):
  ```bash
  cd ~/repos/tasks/workspace/elm-spike
  ELM=$(find ../node_modules/.pnpm/elm* -name elm -type f -path '*bin*' | head -1)
  "$ELM" make src/Dashboard.elm --optimize --output=../app/dashboard-elm.js
  ```
- Shared modules: `Api.elm`, `Ui.elm`, `Dates.elm`.
- The API on :1024 serves REAL task data. GET freely; **never POST/PATCH/
  DELETE.** The annotate/tick inline forms and row actions ship implemented,
  unexercised. Tab/filter/sort clicks are read-only and MAY be exercised.
- NEVER restart the launchd service on :1024.
- **Count compile-fix iterations; report honestly.**
- One commit `elm: dashboard` + ledger line.

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test -f prompts/state/elm-migration/phase-E3.done
test ! -f prompts/state/elm-migration/phase-E4.done
```

## WORK — one slice

Read `app/views/dashboard.js` (437 lines) and `app/dashboard.html` fully.
Port to `src/Dashboard.elm`:

1. **View model**: `GET /api/v1/dashboard` — inspect the real payload first
   (`curl -s http://localhost:1024/api/v1/dashboard | python3 -m json.tool | head -80`);
   decode `states`/`counts`/in-progress per the JS contract.
2. **Querystring state** (`?state=`, `?project=`, `?sort=`): initial values in
   via flags (`window.location.search`). Writing back on control clicks: one
   outbound port `pushQuery : String -> Cmd msg` wired to
   `history.replaceState` in the host page (~3 lines JS). Document it.
3. **Controls**: state chips (tab-btn family — reuse the exact class strings
   incl. `active`), project filter, sort select. Filtering/sorting client-side
   per the JS logic (default sort `due`).
4. **Pinned "In progress"** section on top; unified list below; annotate +
   tick inline forms (revealed per row; submit = PATCH/POST, unexercised).
5. Host page `app/dashboard-elm.html`; compile; playwright: load, click
   through all four state chips, a project filter, and each sort — real data
   re-renders correctly, querystring updates, console clean. Do NOT submit
   annotate/tick forms.

## POST-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git status --porcelain    # empty
test -f elm-spike/src/Dashboard.elm
git log --oneline -3      # "elm: dashboard" commit
```
Write `phase-E4.done`; report `PHASE E4 RESULT: PASS — <SHA>, iters: <n>`.

## Fail-stop

`git checkout -- .`, write `phase-E4.FAILED`, report
`PHASE E4 RESULT: FAIL — <reason>`. No `.done`.
