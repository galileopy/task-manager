# Phase E3 — Form/detail pages: Capture, Settings, Projects, ProjectDetail, WeeklyReview

## Common context (identical in every phase — read once, obey always)

- Repo: `~/repos/tasks/workspace`, branch `elm-spike` (verify; never switch).
- You are unattended. Uncovered situation → FAIL per Fail-stop; don't improvise.
- Elm sources: `elm-spike/src/`. Compile (npx does NOT work):
  ```bash
  cd ~/repos/tasks/workspace/elm-spike
  ELM=$(find ../node_modules/.pnpm/elm* -name elm -type f -path '*bin*' | head -1)
  "$ELM" make src/<Module>.elm --optimize --output=../app/<page>-elm.js
  ```
- Host-page pattern: `app/tickler-elm.html`; querystring → flags (see
  `app/inbox-elm.html`). Shared modules: `Api.elm`, `Ui.elm`, `Dates.elm`.
- The API on :1024 serves REAL task data. GET freely; **never POST/PATCH/
  DELETE; never click write-action buttons or submit forms.** Ship write
  code unexercised.
- NEVER restart the launchd service on :1024.
- **Count compile-fix iterations per slice; report honestly.**
- Per slice: one commit `elm: <slice>` + ledger line in
  `prompts/state/elm-migration/LEDGER.md`.

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test -f prompts/state/elm-migration/phase-E2.done
test ! -f prompts/state/elm-migration/phase-E3.done
```

## WORK — five slices

- **E3a `Capture.elm`** (views/capture.js + capture.html): the quick-capture
  form. POST is implemented, never exercised. Note: `index.html` is a copy of
  capture — do NOT port it separately; E5 will point it at the same module.
- **E3b `Settings.elm`** (views/settings.js): read the JS to see what it
  manages; port faithfully. Any localStorage use → flags in + one port out
  (document it in a comment and in the host page).
- **E3c `Projects.elm`** (views/projects.js): project list with counts.
- **E3d `ProjectDetail.elm`** (views/project.js): reads `?project=` — flag.
  Row actions per its preset.
- **E3e `WeeklyReview.elm`** (views/weekly-review.js): the tab flow. Tabs are
  pure client-side state — verify tab switching in playwright (read-only, safe).

Each slice: host page `app/<page>-elm.html`, compile, render-check, commit,
ledger — same procedure as E2.

## POST-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git status --porcelain    # empty
ls elm-spike/src/Capture.elm elm-spike/src/Settings.elm elm-spike/src/Projects.elm elm-spike/src/ProjectDetail.elm elm-spike/src/WeeklyReview.elm
git log --oneline -7      # 5 new "elm:" commits
```
Playwright: five `-elm.html` pages render, weekly-review tabs switch,
console clean. Write `phase-E3.done`; report
`PHASE E3 RESULT: PASS — <SHAs>, iters: <a..e>`.

## Fail-stop

`git checkout -- .` (failing slice only), write `phase-E3.FAILED`, report
`PHASE E3 RESULT: FAIL — <reason>`. No `.done`.
