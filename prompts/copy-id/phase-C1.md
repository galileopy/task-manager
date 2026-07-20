# Phase C1 — Dashboard: single "copy id" button as the first row column

Taskwarrior task `cbe80d9b`. One phase, fail-stop, unattended.

## Common context (read once, obey always)

- Repo: `~/repos/tasks/workspace`, branch **`main`** (verify with
  `git branch --show-current`; NEVER switch or create branches).
- You are unattended. Any situation this prompt does not cover → **Fail-stop**
  (see bottom); do not improvise scope.
- **Safety — the real store is live.** The launchd service on
  **`http://localhost:1024`** fronts the REAL Taskwarrior store. Do **not** POST/
  PATCH/DELETE against it, do **not** click write buttons on it, do **not**
  restart it. The e2e suite runs itself against an isolated disposable store on
  `:4199` — you never manage that by hand; just run `pnpm test:e2e`.
- **Writes allowed ONLY in**: `elm-spike/src/Dashboard.elm`, the compiled
  `app/dashboard-elm.js`, `app/tailwind.src.css` + built `app/app.css` (only if
  you add/change a class), and this phase's state files under
  `prompts/state/copy-id/`. Everything else — other Elm modules, other pages'
  HTML, `server/`, `app/base.js`, **`e2e/` (READ-ONLY)** — is off limits.
- **Behavior-frozen gate**: `pnpm test:e2e` is **55/55** now and must stay
  **55/55**. No e2e test references the id/copy/uuid controls, so this change
  should not require touching any test. If a test fails, your change is wrong —
  fix the Elm, never the test. A change that "needs" a test edit is out of
  scope → Fail-stop.
- Elm compile (npx does NOT work):
  ```bash
  cd ~/repos/tasks/workspace/elm-spike
  ELM=$(find ../node_modules/.pnpm/elm* -name elm -type f -path '*bin*' | head -1)
  "$ELM" make src/Dashboard.elm --optimize --output=../app/dashboard-elm.js
  ```
- CSS (only if class strings change): `pnpm --filter @tasks/app css:build`
  from the workspace root. Edit `app/tailwind.src.css`, NEVER `app/app.css`.
- Count compile-fix iterations and report honestly.

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # main
git status --porcelain                        # empty
test ! -f prompts/state/copy-id/phase-C1.done
pnpm test:e2e 2>&1 | tail -1                  # 55 passed — green BEFORE you touch anything
```

Read `elm-spike/src/Dashboard.elm` fully around the row renderer (`taskRow`,
~line 960+) and the two section renderers (`inProgressSection`,
`listSection`). Understand the current `c-id` cell and the `CopyUuid` /
`copyUuid` port path.

## The change

Today each row's `c-id` cell holds a `span.uuid` (the short uuid text) **plus**
a separate "copy" button (`Ui.actionButton False "copy" False (CopyUuid ...)`),
and it sits mid-row (after `c-desc`/`c-meta`).

Collapse that two-element combo into **one button** that:

1. **Is the first `<td>` of every row** — before `c-desc`. (Reorder the cells
   in `taskRow`; the table has no `<thead>`/`colgroup`, so only the `<td>`
   order matters. Apply to rows rendered by BOTH `inProgressSection` and
   `listSection` — they share `taskRow`, so one change covers both.)
2. **Shows the short uuid as its label** (so the id stays visible) and **copies
   the full uuid on click** — keep the existing `CopyUuid t.uuid` message and
   the `copyUuid` port exactly as they are. Give it a `title`/aria-label like
   "copy id" for affordance.
3. Replaces the old `c-id` cell entirely — remove the `span.uuid` +
   separate copy button and the wrapping `div.inline-flex...`. Use a clear
   class (e.g. `c-copyid` / a `copy-id` button class) and style it in
   `tailwind.src.css` so its box height matches the other row buttons (the
   solid/ghost `.btn` boxes are 34px — see the existing `.btn` transparent-
   border rule). Keep it visually a button.

Everything else on the row (desc, meta, the default-action button, the `⋯`
actions popover) stays as-is, just shifted one column right by the new first
cell.

Compile Dashboard; rebuild css if you added/changed a class. `pnpm test:e2e`
→ 55/55. Commit once: `dashboard: single copy-id button as first row column`.

## ACCEPTANCE COMMANDS (orchestrator re-runs verbatim — do not trust your own report)

```bash
cd ~/repos/tasks/workspace
pnpm test:e2e 2>&1 | tail -1                  # 55 passed
git status --porcelain                        # empty (one commit made)
git diff HEAD~1..HEAD --stat -- e2e/ server/ app/base.js app/*.html elm-spike/src/  # only Dashboard.elm under elm-spike/, nothing in e2e/server/base.js/*.html
git diff HEAD~1..HEAD --name-only              # Dashboard.elm, dashboard-elm.js, (tailwind.src.css + app.css only if class changed)
grep -n "CopyUuid\|copyUuid" elm-spike/src/Dashboard.elm  # port + msg still present
```

## POST-RUN CHECK / report

Write `prompts/state/copy-id/phase-C1.done` with: commit SHA, compile-fix
iteration count, `RESULT: PASS`. Then report one line:
`PHASE C1 RESULT: PASS — <SHA>, iters: <n>, 55/55`.

## Fail-stop

`git checkout -- .` (discard the failing work), write
`prompts/state/copy-id/phase-C1.FAILED` with the reason, report
`PHASE C1 RESULT: FAIL — <reason>`. Do not write `.done`. Do not leave the tree
dirty.
