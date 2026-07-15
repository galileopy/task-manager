# Phase 0 — Clean slate

Commit all pending work in the `workspace/` git repo so the migration starts
from a clean, reviewable baseline. **No migration work happens in this phase.**

Working directory: `~/repos/tasks/workspace` (its own git repo — never touch
the outer `~/repos/tasks`).

## Preconditions (check first; FAIL if any is false)

1. `git rev-parse --is-inside-work-tree` succeeds when run in `workspace/`.
2. `curl -so /dev/null -w '%{http_code}' localhost:1024/` returns 200 (the
   launchd service is up; later phases verify against it).
3. `workspace/prompts/state/phase-0.done` does NOT exist (else you're a re-run:
   stop and report success-already).

## Work

1. `cd ~/repos/tasks/workspace && git status --porcelain`.
   - If clean: nothing to commit; proceed to Checkpoint using `git rev-parse HEAD`.
2. Review the dirty files with `git diff --stat`. Expected (as of plan time):
   `app/app.css`, `app/dashboard.html`, `app/inbox.html`, `app/views/dashboard.js`,
   `app/views/inbox.js`, `server/gtd/api.mjs`, `server/server.mjs`,
   `shared/vocab.js`. Other files may also appear — commit them too; this is a
   snapshot commit, not a curated one.
3. Sanity check nothing is broken before committing:
   - `node --check` every modified `.js`/`.mjs` file — all must exit 0.
   - `curl -so /dev/null -w '%{http_code}' localhost:1024/` = 200 and
     `curl -s localhost:1024/api/v1/dashboard | head -c 100` returns JSON
     (starts with `{`).
   - If a check fails: FAIL (do not "fix" pre-existing work in this phase).
4. Commit everything:
   - `git add -A`
   - `git commit -m "Pre-Tailwind-migration snapshot: capture form, filter bar styling, pending server work"`
   - Note: run `git` commands one at a time, never chained with `&&`.

## Checkpoint

On success, write `~/repos/tasks/workspace/prompts/state/phase-0.done`:

```
phase: 0
commit: <git rev-parse HEAD>
verified: node --check all modified js PASS
verified: GET / 200 PASS
verified: GET /api/v1/dashboard JSON PASS
verified: git status clean after commit PASS
```

On failure, write `phase-0.FAILED` with the failing command, its full output,
and `git status --porcelain` output. Do not commit anything on failure.
