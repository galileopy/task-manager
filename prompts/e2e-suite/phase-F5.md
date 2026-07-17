# Phase F5 — Suite hardening + wiring + docs

## Common context

Identical to `phase-F1.md` → "Common context". EXCEPTION to the e2e-only
write rule, allowed in this phase only: the root `package.json` script entry
and the two documentation edits named in F5c. Nothing else.

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test -f prompts/state/e2e-suite/phase-F4.done
test ! -f prompts/state/e2e-suite/phase-F5.done
pnpm exec playwright test --config e2e/playwright.config.mjs   # green before you start
```

## WORK — three slices

- **F5a — determinism hardening**: run the suite with `--repeat-each=2` and
  then twice back-to-back; fix any flake/inter-test dependence found (test
  files and helpers only). If tests currently require a single worker,
  verify `workers: 1` is set explicitly in the config with a comment saying
  why; if parallel-safe, say so in the report. Commit.
- **F5b — `pnpm test:e2e`**: add the script to the workspace root
  `package.json` (`playwright test --config e2e/playwright.config.mjs`);
  verify `pnpm test:e2e` green from the root. Commit.
- **F5c — docs**: write `e2e/README.md` (what the suite covers — the E6
  checklist mapping, how isolation works, how to run one spec, how reset
  works, how to add a test) and add a one-line `pnpm test:e2e` entry to the
  Commands section of `workspace/CLAUDE.md`. Commit.

## ACCEPTANCE COMMANDS

```bash
cd ~/repos/tasks/workspace
pnpm test:e2e                                              # green
pnpm exec playwright test --config e2e/playwright.config.mjs --repeat-each=2   # green
grep -rn '1024' e2e/                                       # no output
grep -n 'test:e2e' package.json CLAUDE.md                  # both present
test -f e2e/README.md
git status --porcelain                                     # empty
```

## POST-RUN CHECK / report / Fail-stop

`phase-F5.done` must include the FINAL TALLY: total test count, per-spec-file
counts, suite runtime, worker mode, all fixmes across F1–F5. Report
`PHASE F5 RESULT: PASS — <SHAs>, total tests: <n>, runtime: <s>`.
Fail-stop identical to F1 (`phase-F5.FAILED`).
