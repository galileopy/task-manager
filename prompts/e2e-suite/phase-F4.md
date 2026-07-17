# Phase F4 — Dashboard, projects, project detail, settings, weekly-review specs

## Common context

Identical to `phase-F1.md` → "Common context". Harness + F1–F3 specs exist,
suite green.

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test -f prompts/state/e2e-suite/phase-F3.done
test ! -f prompts/state/e2e-suite/phase-F4.done
pnpm exec playwright test --config e2e/playwright.config.mjs   # green before you start
```

Read `Dashboard.elm`, `Projects.elm`, `ProjectDetail.elm`, `Settings.elm`,
`WeeklyReview.elm` and the corresponding server routes — the code is the spec.

## WORK — four slices

- **F4a `e2e/specs/dashboard.spec.mjs`** — seed across all four states +
  one started task; test: in-progress pinned on top; each state chip filters
  (and writes `?state=` to the querystring); project filter; each sort option;
  inline annotate submit (API shows annotation); inline tick submit (API shows
  it); loading with `?state=...` flags pre-selects. Minimum 7 tests.
- **F4b `e2e/specs/projects.spec.mjs`** — project list shows counts;
  create-project flow → new project appears WITHOUT manual reload (pins E3's
  post-create reload behavior). `e2e/specs/project-detail.spec.mjs` —
  `?project=` loads the right tasks; row actions Done/Drop/move (dual
  assertion). Minimum 5 tests across both files.
- **F4c `e2e/specs/settings.spec.mjs`** — settings render current values;
  change a managed setting → PATCH persists (reload the page, value sticks —
  this is the store assertion here, plus the sidecar-backed API GET).
  Minimum 3 tests.
- **F4d `e2e/specs/weekly-review.spec.mjs`** — tabs switch (client-side);
  the "Mark reviewed" write persists (API); walking the flow end-to-end once.
  Minimum 3 tests.

## ACCEPTANCE COMMANDS

```bash
cd ~/repos/tasks/workspace
pnpm exec playwright test --config e2e/playwright.config.mjs   # green, full suite
grep -rn '1024' e2e/                                           # no output
ls e2e/specs/dashboard.spec.mjs e2e/specs/projects.spec.mjs e2e/specs/project-detail.spec.mjs e2e/specs/settings.spec.mjs e2e/specs/weekly-review.spec.mjs
git status --porcelain                                         # empty
```
Minimum test count added this phase: 18.

## POST-RUN CHECK / report / Fail-stop

Same shape as F1: `phase-F4.done` / `phase-F4.FAILED`, report
`PHASE F4 RESULT: PASS|FAIL — ...`.
