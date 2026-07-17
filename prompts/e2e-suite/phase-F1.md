# Phase F1 — Test harness + proving spec

## Common context (identical in every F-phase — read once, obey always)

- Repo: `~/repos/tasks/workspace`, branch `elm-spike` (verify; never switch).
- You are unattended. Uncovered situation → FAIL per Fail-stop; don't improvise.
- **You write files ONLY under `e2e/`** (F1 additionally: dependency + script
  entries in `package.json` files). App/server/Elm/mcp source is READ-ONLY.
  If a test exposes an app bug: mark the test `test.fixme('<why>')`, keep it
  committed, list it in your report. Never fix app code.
- **Isolation invariants** (from `prompts/e2e-suite/PLAN.md`, binding):
  the literal string `1024` and any real-store path must appear NOWHERE under
  `e2e/`; the test server always gets `TASKRC`/`SIDECAR_PATH` pointing at a
  temp store and an ephemeral or explicitly-chosen high port (default 4199).
- **Dual assertion**: every write test asserts the UI outcome AND the store
  outcome (via the test server's HTTP API).
- **Determinism**: tests seed what they need; no cross-test dependence.
- One commit per slice + ledger line in `prompts/state/e2e-suite/LEDGER.md`.
- pnpm workspace; run installs from the workspace root.

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test ! -f prompts/state/e2e-suite/phase-F1.done
node --version                                # >= 22
```

Read before writing anything: `server/service-test/test-store.mjs`,
`server/server.mjs` (the entrypoint + env vars), `app/capture.html`,
`elm-spike/src/Capture.elm`, and `prompts/state/elm-migration/phase-E6.done`
(the manual smoke record this suite codifies).

## WORK — three slices

### F1a — Dependency + skeleton
Add `@playwright/test` as a devDependency at the workspace root; install;
`npx playwright install chromium` (chromium only). Create `e2e/` with
`playwright.config.mjs`: chromium project only, `webServer` block launching
`node e2e/start-test-server.mjs` with `reuseExistingServer: false`, baseURL
`http://localhost:4199`. Commit `e2e: playwright dep + config skeleton`.

### F1b — Test server + helpers
- `e2e/start-test-server.mjs`: create a scratch store (reuse the logic/pattern
  of `server/service-test/test-store.mjs` — import it if importable, else
  mirror it, including the UDA snippet), then start the server. Prefer
  importing `createApp` from `server/server.mjs` and listening yourself on
  4199; spawning `node server/server.mjs` with env vars is the fallback.
  Print the ready line Playwright's webServer waits for. Clean the temp dir
  on SIGTERM.
- `e2e/helpers/store.mjs`: `seed(request, {...})` helpers that create tasks
  via the test server's own HTTP API (one helper per common shape: inbox item,
  next item, someday, tickler w/ date, waiting, project task) and
  `expectInList(request, list, predicate)` / `expectNotInList(...)`
  store-assert helpers built on the `/api/v1/tasks/<list>` GETs (discover the
  exact endpoints from `server/server.mjs` / `server/gtd/api.mjs` — the code
  is the spec).
- A `resetStore` mechanism so each test starts clean: either a dedicated
  test-only reset (NOT added to server code — e.g. recreate store per worker
  via one worker + beforeEach API cleanup: delete/complete-all is acceptable)
  — choose the simplest deterministic option and document it in a comment.
Commit `e2e: test server + seed/assert helpers`.

### F1c — Proving spec
`e2e/specs/capture.spec.mjs`: (1) capture page loads (Elm mount rendered);
(2) submitting the quick-capture form creates a task → UI feedback appears
AND the task shows up in the inbox API list; (3) capture from `/index.html`
(same module) works too. Minimum 3 tests. Run the suite green. Commit
`e2e: capture proving spec`.

## ACCEPTANCE COMMANDS (the orchestrator re-runs these verbatim)

```bash
cd ~/repos/tasks/workspace
pnpm exec playwright test --config e2e/playwright.config.mjs   # green
grep -rn '1024' e2e/                                           # no output
git status --porcelain                                         # empty
```
Minimum test count: 3.

## POST-RUN CHECK / report

Write `prompts/state/e2e-suite/phase-F1.done`: SHAs, test count, how reset
works, any fixmes, `RESULT: PASS`. Report
`PHASE F1 RESULT: PASS — <SHAs>, tests: <n>`.

## Fail-stop

`git checkout -- .` (uncommitted only), write
`prompts/state/e2e-suite/phase-F1.FAILED` with the reason, report
`PHASE F1 RESULT: FAIL — <reason>`. No `.done`. Kill any server you left
running.
