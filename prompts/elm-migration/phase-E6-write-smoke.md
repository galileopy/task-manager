# Phase E6 — Write-path smoke test against a scratch Taskwarrior store

## Common context (read once, obey always)

- Repo: `~/repos/tasks/workspace`, branch `elm-spike` (verify; never switch).
- You are unattended. Uncovered situation → FAIL per Fail-stop; don't improvise.
- **THE PRIME SAFETY RULE**: the launchd service on **:1024** fronts the REAL
  task store (`~/repos/tasks/.task/`). In this phase you will run a SECOND
  server on **:4173** backed by a disposable scratch store — **all writes go
  to :4173 only.** Never POST/PATCH/DELETE to :1024, never click a button on
  any :1024 page, never run `task` without `rc:` pointing at the scratch
  taskrc, and NEVER restart the launchd service.
- Every Playwright navigation in this phase targets `http://localhost:4173/...`.
  Before EACH write action, confirm the page URL starts with
  `http://localhost:4173` — if it doesn't, FAIL immediately.
- Elm compile (only if a fix is needed; npx does NOT work):
  ```bash
  cd ~/repos/tasks/workspace/elm-spike
  ELM=$(find ../node_modules/.pnpm/elm* -name elm -type f -path '*bin*' | head -1)
  "$ELM" make src/<Module>.elm --optimize --output=../app/<page>-elm.js
  ```
- **Count compile-fix iterations; report honestly.** One commit per slice that
  changes tracked files + ledger line in `prompts/state/elm-migration/LEDGER.md`.

## Why this phase exists

E1–E5 ported and cut over all 13 pages, but because the only running backend
was the real store, every write path (capture POST, row actions, clarify save,
edit modal, annotate/tick, project create, settings) shipped compiler-checked
but **never executed**. This phase stands up an isolated instance and clicks
every write button once.

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test -f prompts/state/elm-migration/phase-E5.done
test ! -f prompts/state/elm-migration/phase-E6.done
curl -s -o /dev/null -w '%{http_code}' http://localhost:1024/   # 200 (launchd up; do not touch further)
```

## WORK — three slices

This phase is TEST-ONLY. The prep code changes (env-overridable `SIDECAR_PATH`,
gitignored `.scratch-store/`) are already committed (`1936e48`) — do not touch
server code. The ONLY code you may change is an Elm module, and only to fix a
bug this smoke test itself exposes (E6b rules).

### E6a — Stand up the scratch instance on :4173

1. Create the scratch store (persistent for this phase, disposable after —
   pattern mirrors `server/service-test/test-store.mjs`):
   ```bash
   SCRATCH=~/repos/tasks/workspace/.scratch-store
   mkdir -p "$SCRATCH/task"
   cat ~/repos/tasks/workspace/mcp/taskrc.uda-snippet > /tmp/udas.txt
   printf 'data.location=%s\n\n' "$SCRATCH/task" > "$SCRATCH/taskrc"
   cat ~/repos/tasks/workspace/mcp/taskrc.uda-snippet >> "$SCRATCH/taskrc"
   ```
   (`.scratch-store/` is already gitignored.)
2. Start the server (background, from `server/`):
   ```bash
   cd ~/repos/tasks/workspace/server
   TASKRC="$SCRATCH/taskrc" SIDECAR_PATH="$SCRATCH/gtd-sidecar.json" node server.mjs
   ```
   Run this via a background shell; capture its PID so you can kill it at the
   end. Verify: `curl -s http://localhost:4173/api/v1/tasks/inbox` returns
   `[]`-ish JSON (empty store), and that a GET to :1024 inbox differs (proof
   the stores are separate).
3. Seed one task per state, via the API on :4173 (these POSTs are themselves
   part of the smoke) or via `task rc:$SCRATCH/taskrc ... add`:
   an inbox item (no tags), `+next` item, `+someday` item, `+tick` item with
   `wait:`+`due:`, `+waiting` item, a started (`+ACTIVE`) `+next` item, and two
   items under `project:demo`. Verify each lands on the right page via GET.

No repo commit in this slice — nothing tracked changes.

### E6b — Exercise every Elm write path (Playwright, :4173 only)

Work page by page; after each action, verify BOTH the UI outcome (list
re-renders, item moves/disappears, no console errors) AND the store outcome
(`task rc:$SCRATCH/taskrc ... export` or the relevant GET shows the change).
Re-seed as needed to keep every path testable. The checklist — every row is
mandatory:

| Page | Actions to exercise |
|------|---------------------|
| capture (+ index, same module) | Submit the quick-capture form → task appears in inbox |
| inbox | Open clarify modal on a task; walk the steps; Save each terminal outcome at least once across seeded items: → next, → someday, → tickler (with date), → project assignment; also Drop one |
| tickler | Activate now; Done; Drop |
| today | Done; Drop; the move actions its rows expose |
| someday | Promote/activate action; Done; Drop |
| waiting | Toggle waiting with the inline "waiting on whom?" blocker input; Done |
| ready | Filter bar (read-only ok) + open edit modal, change a field, Save → PATCH persists; row actions Done/Drop |
| dashboard | Inline annotate form submit; inline tick form submit; state chips/filter/sort still fine after writes |
| projects | Create-project flow (the post-create reload was E3's one real bug — verify it) |
| project (?project=demo) | Its row-action preset: Done/Drop/move |
| settings | Change a managed setting → PATCH persists (reload page, value sticks) |
| weekly-review | Walk the tab flow; exercise any write action a tab exposes |

Both themes need only ONE combined check at the end (light + dark body bg
sanity on two pages), not per action. If a write fails: diagnose — if it's an
Elm bug, fix the module, recompile, recount iterations, re-test, commit
`elm: fix <what>`; if it's a pre-existing server bug (reproducible with plain
`curl` against :4173), do NOT fix the server — record it in the report and
move on.

### E6c — Teardown + report

1. Kill the scratch server process. Verify :4173 no longer responds.
2. Remove `.scratch-store/` (it's gitignored scratch — safe to delete).
3. Confirm the real store is untouched: `curl` two :1024 GET endpoints and
   sanity-check nothing from the seed data (descriptions like the seeded ones)
   appears; `git -C ~/repos/tasks status` shows no `.task/` weirdness (it's
   gitignored anyway — this is belt-and-braces).

## POST-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git status --porcelain        # empty
git log --oneline -3          # only "elm: fix" commits, if any were needed
curl -s -o /dev/null -w '%{http_code}' http://localhost:4173/ || true  # not 200 (torn down)
```

Write `prompts/state/elm-migration/phase-E6.done` containing: SHAs, the full
checklist with per-action PASS/FAIL, any bugs found + fixes (with iteration
counts), any recorded pre-existing server bugs, and `RESULT: PASS` only if
every checklist row passed (after fixes). Report
`PHASE E6 RESULT: PASS — <SHAs>, fixes: <n>, iters: <n>`.

## Fail-stop

Kill the scratch server, `git checkout -- .` (uncommitted changes only), write
`prompts/state/elm-migration/phase-E6.FAILED` with the reason and how far the
checklist got, report `PHASE E6 RESULT: FAIL — <reason>`. No `.done`. Never
leave the :4173 server running.
