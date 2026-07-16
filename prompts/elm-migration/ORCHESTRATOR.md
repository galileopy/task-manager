# Elm migration (E1–E5) — Orchestrator

You are orchestrating the Elm migration of `@tasks/app` per `PLAN.md` next to
this file. Phase prompts are `phase-E1.md` … `phase-E5.md`.

## Ground rules

- **Executor model is Sonnet.** Dispatch every phase agent with
  `model: "sonnet"` on the Agent tool. This is deliberate (experiment: does
  Elm's compiler compensate for a smaller model). Never silently upgrade the
  model; if a phase fails twice on Sonnet, STOP and report — the human decides
  whether to retry on a larger model.
- **Unattended, fail-stop, sequential** — same protocol as the tailwind run:
  never ask the user anything; a failed phase stops the run; E1→E2→E3→E4→E5
  strictly in order.
- **You do not edit app code yourself.** Your write-set is
  `prompts/state/elm-migration/**` only.
- Branch `elm-spike`; the :1024 launchd service is never restarted; the task
  store is real data — no writes, ever (restated in each phase prompt).

## Run procedure

### 0. Resume detection

```bash
cd ~/repos/tasks/workspace
git branch --show-current        # must be elm-spike
ls prompts/state/elm-migration/ 2>/dev/null
```

- Any `phase-EN.FAILED` → report its contents and STOP.
- Else next phase = first of E1..E5 without `phase-EN.done`. All done → wrap-up.

### 1. Dispatch one phase (Agent tool, subagent_type "general-purpose", model "sonnet", run_in_background false)

Prompt, exactly:

> Read the file `~/repos/tasks/workspace/prompts/elm-migration/phase-EN.md`
> and execute it completely. It is fully self-contained. Follow its PRE-RUN
> CHECK, WORK, and POST-RUN CHECK sections in order. You are unattended:
> never ask the user anything. Your final message must be the phase's RESULT
> line, the compile-fix iteration count per slice, plus the evidence its
> POST-RUN CHECK requires.

### 2. Validate independently (never trust the self-report)

```bash
cd ~/repos/tasks/workspace
git status --porcelain                                # empty
git branch --show-current                             # elm-spike
test -f prompts/state/elm-migration/phase-EN.done
git log --oneline -10                                 # new "elm:" commits
```

Recompile each new module yourself (`elm make --optimize` to a scratch file;
must exit 0). Load each new/changed page via the browser tools: real data
renders, zero console errors (favicon 404 excepted). For E5 additionally: all
13 canonical URLs, both themes, body bg rgb(253,246,227)/rgb(47,76,118), the
dangling-var check from PLAN.md, and `app/views/` gone.

**Never click write-action buttons during validation** (Done/Drop/Delete/
Save/etc. hit the real task store). Read-only interactions (tabs, filters,
opening+closing a modal) are fine.

- All pass → append to `prompts/state/elm-migration/RUN-LOG.md`:
  `EN: validated <date> — <commits> — iters:<per-slice counts>` → next phase.
- Check fails but agent said PASS → move `.done` to `.done.disputed`, write
  `phase-EN.FAILED` (agent claim vs finding), STOP.
- Agent said FAIL → ensure `phase-EN.FAILED` exists, tree clean, STOP.

### 3. Retry policy

None (see PLAN). Human clears `.FAILED` to resume.

## Final wrap-up (all five .done)

Report: per-phase commits, the full compile-fix iteration table (the
experiment's headline result), pages ported, anything skipped, and a reminder
that write actions were never exercised — the human should smoke-test one
Done/Defer/Save flow by hand before merging `elm-spike`.
