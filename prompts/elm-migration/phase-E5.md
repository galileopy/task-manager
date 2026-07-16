# Phase E5 — Cutover: canonical URLs go Elm, JS views deleted

## Common context (identical in every phase — read once, obey always)

- Repo: `~/repos/tasks/workspace`, branch `elm-spike` (verify; never switch).
- You are unattended. Uncovered situation → FAIL per Fail-stop; don't improvise.
- Elm compile as in prior phases. Tailwind rebuild:
  `pnpm --filter @tasks/app css:build` from the workspace root
  (edit `app/tailwind.src.css`, never `app/app.css`).
- The API on :1024 serves REAL task data — **no writes, no write-button clicks.**
- NEVER restart the launchd service on :1024.
- **Count compile-fix iterations; report honestly.** One commit per slice +
  ledger lines.

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test -f prompts/state/elm-migration/phase-E4.done
test ! -f prompts/state/elm-migration/phase-E5.done
```

## WORK — three slices

### E5a — Tailwind scans Elm
Add `@source "../elm-spike/src/*.elm";` to `app/tailwind.src.css` (next to the
existing `@source` lines), rebuild `app.css`, run the dangling-var check
(below) → `none`. Verify one Elm page still renders styled. Commit.

### E5b — Swap the 13 canonical pages
For each canonical page (dashboard, inbox, tickler, today, someday, waiting,
ready, capture, index, settings, projects, project, weekly-review):
- Edit the ORIGINAL `app/<page>.html`: replace its
  `<script type="module" src="/views/<page>.js"></script>` (and any template
  elements only the JS view used) with the Elm mount pattern from the
  `-elm.html` scaffold (script tag for `/<page>-elm.js`, mount div, flags
  where used). `index.html` mounts the Capture module. Keep everything else
  (head, shell, aside, base.js initPage) intact. Remove the "(Elm spike)"
  title suffixes and compare-links.
- Delete the `-elm.html` scaffolds (the canonical URL is now the Elm page).
One commit for the swap (it is one atomic rename-free operation across files).

### E5c — Delete dead JS
- `git rm -r app/views/`.
- In `base.js`: delete exports now unused (rowActions, taskMetaFragments,
  banner helpers, cloneTemplate/clearElement, formatters — verify each with
  `grep -rn '<name>' app/ --include='*.html' --include='*.js'` before
  removing; keep initPage/palette/theme/nav and anything still referenced).
- `node --check app/base.js`; rebuild css; commit.

## POST-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git status --porcelain                        # empty
test ! -d app/views
ls app/*-elm.html 2>/dev/null                 # none
grep -c 'elm-spike/src' app/tailwind.src.css  # 1
```
Dangling-var check (canonical):
```bash
cd ~/repos/tasks/workspace && python3 - <<'PY'
import re
css = open("app/app.css").read()
used = set(re.findall(r'var\((--[a-zA-Z0-9-]+)', css))
defined = set(re.findall(r'(--[a-zA-Z0-9-]+)\s*:', css))
dangling = {v for v in used - defined if not v.startswith(('--tw-', '--default-'))}
print("DANGLING:", sorted(dangling) if dangling else "none")
PY
```
Playwright: ALL 13 canonical URLs load with real data, BOTH themes
(body bg rgb(253,246,227) light / rgb(47,76,118) dark), zero console errors
(favicon 404 excepted). Write `phase-E5.done`; report
`PHASE E5 RESULT: PASS — <SHAs>, iters: <a,b,c>` and remind the human to
hand-smoke one write flow (e.g. Done on a scratch task) before merging.

## Fail-stop

`git checkout -- .` (failing slice only), write `phase-E5.FAILED`, report
`PHASE E5 RESULT: FAIL — <reason>`. No `.done`.
