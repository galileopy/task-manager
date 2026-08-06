# E2E suite

End-to-end tests for the local-first GTD task manager (`@task-manager/server` + the
static `@task-manager/app` SPA, Elm-backed pages). Playwright drives a **real** instance
of the app (`createApp` — the same Express app the launchd service runs) against
a **disposable** Taskwarrior store on a high test port, and asserts every write
twice: the UI outcome AND the store outcome (via the server's own HTTP API).

This suite codifies the manual write-path smoke recorded in
`prompts/state/elm-migration/phase-E6.done` (the "E6 checklist") into automated
regression coverage.

## Running

From the workspace root:

```bash
pnpm test:e2e                                              # whole suite
pnpm exec playwright test --config e2e/playwright.config.mjs   # equivalent
```

Run one spec / one test / repeat for flake-hunting:

```bash
pnpm exec playwright test --config e2e/playwright.config.mjs e2e/specs/today.spec.mjs
pnpm exec playwright test --config e2e/playwright.config.mjs -g "Done completes"
pnpm exec playwright test --config e2e/playwright.config.mjs --repeat-each=2
```

Playwright boots the test server itself (`webServer` in `playwright.config.mjs`)
and waits on the base URL before running specs; you do not start a server by
hand. `reuseExistingServer: false` guarantees a fresh boot every run.

## Isolation

The suite never touches the production store or the launchd service.

- **Dedicated test server** — `e2e/start-test-server.mjs` is the Playwright
  `webServer` entrypoint. It creates a scratch Taskwarrior store with
  `createTestStore` (from `server/service-test/test-store.mjs` — the same helper
  the service-test harness uses, so the temp `.taskrc` carries the exact UDA
  snippet `pnpm run setup` installs), constructs `TaskService` + `Sidecar` pointed at
  that temp store, and runs `createApp` on the test port. The temp dir is
  destroyed on `SIGTERM`/`SIGINT`.
- **High, explicit port** — `4199` (in `playwright.config.mjs` and honoured by
  the test server). Never the production service port. The literal production
  port string appears nowhere under `e2e/`.
- **No real-store fallback** — the test server has no path that would fall back
  to the real store even if misconfigured.

## Reset (per-test clean)

There is ONE test server process backed by ONE scratch store, and the config runs
a **single worker** (`workers: 1`, `fullyParallel: false`) so the shared store is
mutated serially and deterministically. Each spec's `beforeEach` calls
`resetStore(request)` from `helpers/store.mjs`, which:

1. Drops every task the store currently holds (enumerated via the read API —
   `GET /api/v1/tasks` plus the tickler list, since ticklers sit in TW `waiting`
   status and aren't "pending" — and dropped via the existing drop route). No
   reset route is added to the server; app source is read-only to the suite.
2. Restores the sidecar **settings** to their defaults (`DEFAULT_SETTINGS` in
   `server/gtd/sidecar.mjs`: inbox 7 / waiting 14 / someday 30, no default
   context). Settings live in the JSON sidecar, not the task store, so a
   threshold PATCH would otherwise leak into every later test in the same process
   — an inter-test dependence that surfaces under `--repeat-each`. Contexts are
   additive-only and no test asserts their absence, so they are not reset.

Each test therefore arranges its own world and depends on nothing prior. Serial
execution makes that cleanup deterministic and parallel-safe by construction.

## Layout

- `playwright.config.mjs` — chromium-only, single worker, `webServer` block,
  `outputDir` kept under `e2e/` (gitignored) so `git status` stays clean.
- `start-test-server.mjs` — the disposable test server (above).
- `helpers/store.mjs` — `seed.*` fixtures (one per GTD shape: inbox, next,
  someday, waiting, tickler, projectTask, nextInContext), the
  `expectInList` / `expectNotInList` / `listTasks` store-assert helpers built on
  the `/api/v1/tasks/<list>` GETs, the `createProject` / `createContext` /
  `getProject` resource helpers, and `resetStore`.
- `specs/*.spec.mjs` — one spec file per page/surface (see mapping below).

## Coverage — E6 checklist mapping

| Spec file | E6 checklist rows it codifies | Tests |
|-----------|-------------------------------|-------|
| `capture.spec.mjs` | quick-capture submit → inbox; capture via `/index.html` | 3 |
| `inbox.spec.mjs` | inbox clarify → next / someday / tickle+date / project; row Drop | 6 |
| `tickler.spec.mjs` | tickler Activate now / Done / Drop; "Returns \<date\>" label | 4 |
| `today.spec.mjs` | today Done / Drop / move → Someday / move → Waiting (inline blocker) | 5 |
| `someday.spec.mjs` | someday → Next / Done / Drop; empty state | 5 |
| `waiting.spec.mjs` | waiting Done / move → Next; blocker shown | 3 |
| `ready.spec.mjs` | ready filter bar; edit modal PATCH; row Complete / Drop | 5 |
| `dashboard.spec.mjs` | inline annotate; inline tick; state chips / project filter / sort querystring | 7 |
| `projects.spec.mjs` | create-project flow (immediate appearance, E3 bug) | 2 |
| `project-detail.spec.mjs` | `?project=` loads the project; row Complete / Drop / move → Someday | 4 |
| `settings.spec.mjs` | render thresholds; threshold PATCH persists; add context | 3 |
| `weekly-review.spec.mjs` | Get Clear / Get Current tab flow; Mark reviewed | 3 |
| `regressions.spec.mjs` | pins the three E6 Elm fixes: modal-swallowed clicks (1f14c97), dashboard tick form (38fad49), Open-project `?project=` link (0a06d20) | 3 |

## Adding a test

1. Put it in the spec file for the page/surface under test (or add a new
   `specs/<page>.spec.mjs`).
2. `import { test, expect } from '@playwright/test'` and the helpers you need
   from `../helpers/store.mjs`. Add a `test.beforeEach` that calls
   `resetStore(request)` so the test starts clean.
3. **Arrange** with `seed.*` (fixtures go through the real write API, not by
   poking Taskwarrior). **Act** through the UI (`page.*`). **Assert twice**: the
   UI outcome (`expect(page…)`) AND the store outcome
   (`expectInList` / `expectNotInList`, or a resource GET). This dual assertion
   is required for every write test.
4. Never write to any port other than the test port, and never reference a
   real-store path. If a test exposes an app bug, mark it `test.fixme('<why>')`
   and leave it committed — do not fix app source from the suite.
