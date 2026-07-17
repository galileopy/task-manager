# Phase G1 — `Ui.modal`: shared modal shell

## Common context (identical in every G-phase — read once, obey always)

- Repo: `~/repos/tasks/workspace`, branch `elm-spike` (verify; never switch).
- You are unattended. Uncovered situation → FAIL per Fail-stop; don't improvise.
- Binding invariants: `prompts/elm-refactor/PLAN.md` → "Non-negotiable
  invariants". Read them. In short: e2e/, app HTML, server, base.js READ-ONLY;
  behavior frozen (`pnpm test:e2e` 53/53 unchanged is the gate); writes only
  in `elm-spike/` + compiled `app/*-elm.js`.
- Elm compile (npx does NOT work):
  ```bash
  cd ~/repos/tasks/workspace/elm-spike
  ELM=$(find ../node_modules/.pnpm/elm* -name elm -type f -path '*bin*' | head -1)
  "$ELM" make src/<Module>.elm --optimize --output=../app/<page>-elm.js
  ```
- **Count compile-fix iterations per slice; report honestly.**
- One commit per slice + ledger line in `prompts/state/elm-refactor/LEDGER.md`.

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # elm-spike
git status --porcelain                        # empty
test ! -f prompts/state/elm-refactor/phase-G1.done
pnpm test:e2e 2>&1 | tail -1                  # 53 passed — green BEFORE you touch anything
wc -l elm-spike/src/Inbox.elm elm-spike/src/Ready.elm elm-spike/src/Ui.elm  # record baseline
```

Read `Inbox.elm` and `Ready.elm` modal view code fully, and
`git show 1f14c97` (the backdrop-click fix both modals carry — the pattern
your abstraction must bake in).

## WORK — two slices

### G1a — the component
Add to `Ui.elm` (or `Ui/Modal.elm` if cleaner) a modal shell:
`Ui.modal { onClose : msg, title : String, footer : List (Html msg) } -> List (Html msg) -> Html msg`
(adapt the exact record to what the two call sites need — the code is the
spec). It MUST own: the backdrop with `onClick onClose`, the content wrapper
with `stopPropagationOn "click"` (this is the point — the E6 bug becomes
impossible at call sites), the header + close button, the footer slot. Reuse
the exact class strings the two modals use today so rendered DOM is
unchanged. Compile-check via one consuming module. Commit `elm: Ui.modal shell`.

### G1b — refactor both call sites
Rewrite Inbox's clarify modal and Ready's edit modal onto `Ui.modal`, deleting
their hand-rolled backdrop/wrapper/header markup. Recompile inbox + ready
outputs. Run `pnpm test:e2e` → 53/53 (the modal regression test is the
sentinel). Report before/after line counts. Commit `elm: modals onto Ui.modal`.

## ACCEPTANCE COMMANDS (orchestrator re-runs verbatim)

```bash
cd ~/repos/tasks/workspace
pnpm test:e2e 2>&1 | tail -1                  # 53 passed
git status --porcelain                        # empty
git diff HEAD~2..HEAD --stat -- e2e/ server/ app/base.js app/tailwind.src.css  # empty
wc -l elm-spike/src/Inbox.elm elm-spike/src/Ready.elm elm-spike/src/Ui.elm
```

## POST-RUN CHECK / report

`prompts/state/elm-refactor/phase-G1.done`: SHAs, iterations, before/after
line table, `RESULT: PASS`. Report
`PHASE G1 RESULT: PASS — <SHAs>, iters: <a,b>, lines: <before>-><after>`.

## Fail-stop

`git checkout -- .` (failing slice only), write
`prompts/state/elm-refactor/phase-G1.FAILED`, report
`PHASE G1 RESULT: FAIL — <reason>`. No `.done`.
