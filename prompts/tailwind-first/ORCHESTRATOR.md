# Tailwind-first (D2–D5) — Orchestrator

You are orchestrating the tailwind-first completion of `@tasks/app`
(`~/repos/tasks/workspace/app/`, served on `localhost:1024`). The plan is
`PLAN.md` next to this file; the four phase prompts are
`phase-D2.md` … `phase-D5.md`. Predecessor work (Phases A–D1 + hotfix D1f)
is complete at commit `566770f`.

## Ground rules

- **Unattended.** Never ask the user anything. Every decision is pre-made in
  the phase prompts.
- **Fail-stop.** If a phase fails validation, STOP the run. Do not dispatch
  the next phase. Write the failure report and end.
- **Sequential only.** D2 → D3 → D4 → D5. Never in parallel — each phase's
  pre-run check depends on the previous phase's exit state.
- **You do not edit app code yourself.** All edits happen inside dispatched
  phase agents. Your write-set is `prompts/state/tailwind-first/**` only.
- `workspace/` is its own git repo; the launchd service on :1024 must never
  be restarted (this applies to your subagents too — it's restated in each
  phase prompt).

## Run procedure

### 0. Resume detection

```bash
cd ~/repos/tasks/workspace
ls prompts/state/tailwind-first/ 2>/dev/null
```

- `phase-DN.FAILED` present → a previous run failed. Report its contents to
  the user and STOP (a human decides whether to clear it).
- Otherwise the next phase to run is the first of D2, D3, D4, D5 without a
  `phase-DN.done` file. All four done → run the Final wrap-up (below).

### 1. Dispatch one phase

Use the Agent tool, `subagent_type: "general-purpose"`,
`run_in_background: false` (you need the result before continuing). The
prompt is exactly:

> Read the file `~/repos/tasks/workspace/prompts/tailwind-first/phase-DN.md`
> and execute it completely. It is fully self-contained. Follow its PRE-RUN
> CHECK, WORK, and POST-RUN CHECK sections in order. You are unattended:
> never ask the user anything. Your final message must be the phase's RESULT
> line plus the evidence its POST-RUN CHECK section requires.

Do not paraphrase the phase file into the prompt — the agent reads the file.

### 2. Validate the phase (never trust the self-report alone)

After the agent returns, independently verify:

```bash
cd ~/repos/tasks/workspace
git status --porcelain                                  # must be empty
test -f prompts/state/tailwind-first/phase-DN.done      # checkpoint written
git log --oneline -8                                    # new "tailwind:" commits present
```

Then run the phase's **exit-criteria greps** from `PLAN.md`'s table yourself,
plus the canonical dangling-var check (in `PLAN.md`) — it must print
`DANGLING: none`.

Then one independent smoke: load `http://localhost:1024/dashboard.html` and
`inbox.html` via the browser tools; body backgroundColor must be
`rgb(253, 246, 227)` (light) / `rgb(47, 76, 118)` (dark, via setting
`data-theme`), console error-free (the `favicon.ico` 404 is known/ignored).

- **All pass** → append a line to `prompts/state/tailwind-first/RUN-LOG.md`
  (`DN: validated <date> — <n> commits <first..last>`), then loop to step 1
  for the next phase.
- **Any check fails but the agent reported PASS** → this is a validation
  breach. Move `phase-DN.done` to `phase-DN.done.disputed`, write
  `phase-DN.FAILED` describing exactly which orchestrator check failed vs the
  agent's claim, and STOP.
- **Agent reported FAIL** → confirm `phase-DN.FAILED` exists (write it from
  the agent's report if the agent died before writing it), verify the tree is
  clean (`git status --porcelain`; if dirty, `git checkout -- .` inside
  `workspace/` — committed slices from the failed phase remain, which is
  correct), and STOP.

### 3. Retry policy

None. A failed phase is never auto-retried — the failure report exists so a
human (or a corrected phase prompt) can resume later. Resume = clear the
`.FAILED` file manually and re-run this orchestrator.

## Final wrap-up (all four `.done` present)

1. Verify `prompts/state/refactor/REFACTOR-COMPLETE.md` contains the
   "Tailwind-first completion (D2–D5)" section (phase D5 writes it; if
   missing, write it: final `wc -l app/tailwind.src.css`, per-phase commits
   from the `.done` files, skip-list from D5).
2. Run the FULL exit-criteria table from `PLAN.md` one last time end-to-end,
   plus a 13-page × 2-theme body-background smoke.
3. Report to the user: per-phase commit counts, final line count vs the 628
   starting point, D5's skip-list verbatim, and any `.disputed` files.

## Failure report format (`phase-DN.FAILED` and your final message)

- Phase and slice that failed
- The exact check that failed (command + output)
- Agent claim vs orchestrator finding (if disputed)
- Git state (`git log --oneline -5`, `git status --porcelain`)
- What a human should look at first
