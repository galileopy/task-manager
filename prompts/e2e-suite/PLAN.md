# E2E suite — plan (phases F1–F5)

## Goal

Codify the phase-E6 manual smoke into a deterministic Playwright suite at
`workspace/e2e/`, runnable via `pnpm test:e2e` with zero agent involvement.
Every test boots against a disposable scratch store (never the real one),
asserts BOTH the UI outcome and the store outcome, and tears down cleanly.
The suite becomes the behavioral verifier for all future refactors
(abstraction passes, new migrations).

## Non-negotiable invariants (every phase)

1. **Isolation is structural**: the test server is spawned by the harness with
   `TASKRC`/`SIDECAR_PATH` pointing at a temp store and an ephemeral `PORT`.
   No test file may contain `1024` or reference the real store paths.
2. **Dual assertion**: every write test asserts the UI change AND the store
   change (via the test server's API, e.g. GET the relevant list).
3. **Determinism**: each test seeds exactly what it needs (fresh store or
   API-seeded fixtures); no test depends on another test's leftovers; suite
   passes repeatedly back-to-back (`--repeat-each=2` clean).
4. **Test-only phases**: agents write files under `e2e/` (+ the two
   `package.json` script/dep entries in F1). App/server/Elm source is
   READ-ONLY to them — if a test exposes an app bug, the test is marked
   `test.fixme` with a comment and reported; the orchestrator decides.
5. One commit per slice, ledger line per slice in
   `prompts/state/e2e-suite/LEDGER.md`.

## Phases

| Phase | Scope | Size |
|-------|-------|------|
| F1 | Harness: `@playwright/test` dep, `e2e/playwright.config.mjs` (webServer → `e2e/start-test-server.mjs` wiring test-store + env), seed helper (`e2e/helpers/seed.mjs`), store-assert helper, ONE proving spec (capture → inbox) | 1 agent |
| F2 | List pages: tickler, today, someday, waiting specs (row actions: done/drop/activate/moves + blocker input) | 1 agent |
| F3 | Modals + ready: inbox clarify (all outcomes + drop), ready (filter, edit-modal PATCH, row actions), explicit regression tests for the three E6 bugs (modal stays open on inner click; tick form submits; project link param) | 1 agent |
| F4 | Dashboard, projects, project detail, settings, weekly-review specs | 1 agent |
| F5 | Full-suite hardening: `--repeat-each=2` green, parallel-safety check, `pnpm test:e2e` root script, `e2e/README.md`, doc pointer in `workspace/CLAUDE.md` commands section | 1 agent |

Dependencies: F2–F4 all require F1 (the harness) but are independent of each
other; the orchestrator runs them sequentially anyway (fail-stop discipline).
F5 requires F1–F4.

## Orchestrator validation (never trust the agent)

After each phase the ORCHESTRATOR independently:
- runs the suite itself (`pnpm test:e2e` or the phase's spec files) and
  requires green from its own run, not the agent's claim;
- greps `e2e/` for `1024` and for the real store path → must be absent;
- greps each new spec for at least one API-side assertion (dual-assertion
  rule) → spot-reads any spec that looks UI-only;
- verifies test count ≥ the phase's declared minimum;
- confirms the real store is untouched (task count via `task rc:` unchanged
  by the phase, modulo unrelated user activity — investigate any delta);
- confirms git status clean and commits match slices.

## Acceptance criteria for the whole run

- `pnpm test:e2e` green, twice in a row, from the orchestrator's own shell.
- ≥ 30 tests spanning all 13 pages' write paths (the E6b checklist coverage).
- Three named regression tests for the E6 bugs exist and pass.
- No test can touch the real store even if pointed wrong (structural check:
  config contains no real-store fallback).
