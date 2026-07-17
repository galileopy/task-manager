# Phase G3 — `Ui` form-field helpers

## Common context

Identical to `phase-G1.md` → "Common context" (and PLAN.md invariants).

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test -f prompts/state/elm-refactor/phase-G2.done
test ! -f prompts/state/elm-refactor/phase-G3.done
pnpm test:e2e 2>&1 | tail -1                  # 53 passed before you start
wc -l elm-spike/src/Settings.elm elm-spike/src/Capture.elm elm-spike/src/Ready.elm elm-spike/src/Inbox.elm elm-spike/src/Ui.elm
```

Read the form markup in Settings, Capture, Ready's edit modal, Inbox's
clarify modal. Catalogue the repeated labeled-field patterns FIRST; extract
only patterns with ≥ 3 call sites.

## WORK — two slices

### G3a — the helpers
Add to `Ui.elm`: `textField` / `selectField` / `dateField` (and only what the
catalogue justifies — e.g. a `numberField` if Settings repeats it). Signature
style: a small record (label, value, onInput, attrs escape hatch). Reuse the
exact class strings so rendered DOM is unchanged. Commit `elm: Ui form-field
helpers`.

### G3b — apply at call sites
Refactor the catalogued call sites in Settings, Capture, Ready, Inbox onto the
helpers. A field with genuinely unique markup stays hand-rolled — no forcing.
Recompile all four outputs. `pnpm test:e2e` → 53/53. Report before/after line
counts. Commit `elm: forms onto Ui field helpers`.

## ACCEPTANCE COMMANDS

```bash
cd ~/repos/tasks/workspace
pnpm test:e2e 2>&1 | tail -1                  # 53 passed
git status --porcelain                        # empty
git diff HEAD~2..HEAD --stat -- e2e/ server/ app/base.js app/tailwind.src.css  # empty
wc -l elm-spike/src/Settings.elm elm-spike/src/Capture.elm elm-spike/src/Ready.elm elm-spike/src/Inbox.elm elm-spike/src/Ui.elm
```

## POST-RUN CHECK / report / Fail-stop

Same shape as G1: `phase-G3.done` / `phase-G3.FAILED`, report
`PHASE G3 RESULT: PASS|FAIL — <SHAs>, iters, lines <before>-><after>`.
