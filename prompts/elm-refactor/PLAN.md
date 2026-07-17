# Elm refactor — collapse duplication into shared components (phases G1–G4)

## Goal

Reduce `elm-spike/src/` line count by extracting shared abstractions, with
ZERO behavior change. Executor model: **sonnet** (experiment continuation:
suite + compiler as the verifier for a cheaper model). Verifier: the full e2e
suite (`pnpm test:e2e`, 53 tests) must pass UNCHANGED after every phase, plus
compile of all 16 modules.

## Non-negotiable invariants (every phase)

1. **Behavior-frozen**: `e2e/` is READ-ONLY. If a test fails after your
   refactor, your refactor is wrong — fix the Elm, never the test. A refactor
   that "needs" a test change is out of scope → Fail-stop.
2. Writes allowed ONLY in `elm-spike/` (src + elm.json if a package is added)
   and the compiled `app/*-elm.js` outputs. App HTML, server, base.js,
   tailwind: READ-ONLY.
3. After each slice: recompile EVERY module whose imports changed; after each
   phase: recompile ALL page modules (`for m in ...`) so no stale JS ships.
4. Rebuild css only if class strings moved between files
   (`pnpm --filter @tasks/app css:build`) and re-run the dangling-var check if
   so (see phase-E5.md for the canonical check).
5. Report before/after `wc -l` per touched module + total; count compile-fix
   iterations honestly.
6. One commit per slice (`elm: <slice>`), ledger line in
   `prompts/state/elm-refactor/LEDGER.md`.
7. Real store / :1024 off limits (tests use the isolated :4199 harness
   automatically).

## Phases

| Phase | Extraction | Target pages | Est. saving |
|-------|-----------|--------------|-------------|
| G1 | `Ui.modal` — shared modal shell (backdrop w/ CloseMsg, stopPropagation content wrapper, header+close, footer slot). Makes the E6 backdrop-bug class structurally impossible. | Inbox, Ready | ~150–250 |
| G2 | `TaskList.program` — a `Config`-driven `Browser.element` factory absorbing the init/update/fetch/reload wrapper each simple list page repeats. | Tickler, Someday, Waiting (Today only if it stays clean — it may keep its custom program) | ~300–400 |
| G3 | `Ui.textField` / `Ui.selectField` / `Ui.dateField` labeled-form helpers. | Settings, Capture, Ready edit modal, Inbox clarify | ~100–200 |
| G4 | `NoRedInk/elm-json-decode-pipeline` — flatten decoders. | Api, Dashboard, Settings, WeeklyReview (wherever map2..map8 chains live) | ~50–100 |

Sequential, fail-stop. Each phase independent in content but ordered so later
phases refactor already-slimmed files.

## Orchestrator validation per phase (never trust the report)

- Own run: `pnpm test:e2e` → 53/53 green.
- `git status --porcelain` empty; commits match slices.
- `git diff <base>..HEAD --stat -- e2e/ app/*.html server/ app/base.js app/tailwind.src.css`
  → empty (nothing outside the allowed surface; `app/*-elm.js` and
  `elm-spike/` are the only expected paths, plus `app/app.css` only if rule 4
  fired).
- Line counts: verify the claimed reduction with own `wc -l`.
- Spot-read the new abstraction module for scope creep (no behavior additions).

## Acceptance for the whole run

- Suite green from orchestrator's shell after G4; total `elm-spike/src` line
  count reduced by ≥ 500 vs the 6348 baseline; no e2e/app-HTML/server diffs;
  iteration counts reported per slice.
