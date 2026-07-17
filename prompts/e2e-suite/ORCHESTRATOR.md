# E2E suite — orchestrator instructions

You are the orchestrator. You do NOT write tests yourself; you dispatch each
phase to a subagent (model: **opus** — no silent upgrades or downgrades) and
independently validate the result. Fail-stop: a phase that fails validation
halts the run.

## Protocol per phase (F1 → F5, strictly sequential)

1. **Pre-dispatch check** (run yourself):
   - `git -C ~/repos/tasks/workspace branch --show-current` → `elm-spike`
   - `git status --porcelain` → empty
   - previous phase's `.done` exists in `prompts/state/e2e-suite/`
     (F1 has no predecessor), this phase's `.done`/`.FAILED` absent
   - record the real store's task count:
     `task rc:~/repos/tasks/.taskrc rc.confirmation=off count`
2. **Dispatch**: Agent tool, `model: "opus"`, prompt = "Read
   ~/repos/tasks/workspace/prompts/e2e-suite/phase-FN.md and execute it
   exactly. Do not improvise beyond the file."
3. **Independent validation** (never trust the report):
   - `git status --porcelain` empty; commits match the phase's slices.
   - Run the phase's ACCEPTANCE COMMANDS block yourself, from your own shell.
     Green means green in YOUR run.
   - `grep -rn '1024' e2e/` → no matches; `grep -rn '\.taskrc' e2e/` → only
     temp-store paths constructed by the harness (no literal real-store path).
   - Dual-assertion spot check: `grep -Ln 'expect.*api\|assertStore\|request\.'`
     style scan per the phase file; open and read any suspicious spec fully.
   - Real store count unchanged vs step 1 (investigate any delta before
     accepting — user activity is possible, seed-leak is a FAIL).
   - Test count ≥ the phase's declared minimum.
4. **Verdict**: all green → write your own validation note into the phase's
   `.done` (below the agent's content) and proceed. Any check fails → rename
   to `phase-FN.done.disputed`, write `phase-FN.FAILED` with evidence, STOP
   the run, report to the human.
5. Append a line to `prompts/state/e2e-suite/RUN-LOG.md` per phase
   (dispatched / validated / verdict, with your own command outputs cited).

## Global rules

- The real launchd service on :1024 and the real store are OFF LIMITS to
  everyone, including you, except read-only count checks.
- If an agent reports an app bug (test.fixme), do not let it fix the app;
  collect these and report them to the human at the end of the run.
- After F5: run the whole-suite acceptance (PLAN.md bottom) yourself, then
  report the final tally (test count, runtime, fixmes, per-phase iterations).
