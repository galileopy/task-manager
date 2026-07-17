# Phase G4 — decoder flattening with elm-json-decode-pipeline

## Common context

Identical to `phase-G1.md` → "Common context" (and PLAN.md invariants).
Exception granted this phase: `elm-spike/elm.json` may change (adding the
package).

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test -f prompts/state/elm-refactor/phase-G3.done
test ! -f prompts/state/elm-refactor/phase-G4.done
pnpm test:e2e 2>&1 | tail -1                  # 53 passed before you start
grep -rn 'D.map[0-9]\|Decode.map[0-9]' elm-spike/src/ | wc -l   # baseline chain count
```

Note: `elm install` needs the same binary path trick as `elm make`
(`"$ELM" install NoRedInk/elm-json-decode-pipeline` answering yes — use
`yes |` since you're unattended). Network is available for the package fetch;
if the fetch fails, Fail-stop (do NOT vendor the package by hand).

## WORK — one slice

Install `NoRedInk/elm-json-decode-pipeline`. Rewrite the mapN decoder chains
in `Api.elm`, `Dashboard.elm`, and any other module using `map4`+ into
pipeline style (`D.succeed T |> required ... |> optional ...`). Decoders with
≤ 3 fields may stay as-is. Field names, optionality, and defaults must be
byte-identical in meaning — the suite is the proof. Recompile ALL page
modules (every one imports Api). `pnpm test:e2e` → 53/53. Report before/after
line counts + remaining mapN count. Commit `elm: pipeline decoders`.

## ACCEPTANCE COMMANDS

```bash
cd ~/repos/tasks/workspace
pnpm test:e2e 2>&1 | tail -1                  # 53 passed
git status --porcelain                        # empty
git diff HEAD~1..HEAD --stat -- e2e/ server/ app/base.js app/tailwind.src.css  # empty
grep -rn 'D.map[4-9]\|Decode.map[4-9]' elm-spike/src/ | wc -l   # ~0
wc -l elm-spike/src/*.elm | tail -1
```

## POST-RUN CHECK / report / Fail-stop

Same shape as G1: `phase-G4.done` / `phase-G4.FAILED`, report
`PHASE G4 RESULT: PASS|FAIL — <SHA>, iters, total lines <before>-><after>`.
