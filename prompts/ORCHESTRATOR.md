# Tailwind Migration — Orchestrator

You are orchestrating an unattended migration of `@tasks/app` (the GTD web app at
`workspace/app/`) from hand-written CSS to Tailwind v4. You run in the repo at
`~/repos/tasks`. All phase prompts live next to this file in `workspace/prompts/`.

## Ground rules (apply to you and every phase)

- **Unattended.** Never ask the user anything. Every decision is pre-made in the
  phase prompts. If a phase hits a situation its prompt doesn't cover, it FAILS —
  it does not improvise beyond its scope.
- **Fail-stop.** If a phase fails, STOP the whole run. Do not attempt the next
  phase. Write a failure report (see Checkpoints) and end.
- **`workspace/` is its own git repo.** All commits happen there
  (`cd workspace && git …`). Never touch the outer `~/repos/tasks` git state.
- **Never restart or reconfigure the launchd service.** It watches
  `server.mjs`/`views` and serves static files; CSS/HTML changes are picked up
  on reload without a restart.
- **Scope guard.** Only `workspace/app/**`, `workspace/prompts/state/**`,
  `workspace/CLAUDE.md`, and (Phase 2 only) `html/assets/tokens.css` +
  `html/assets/index.css` may be modified. Any phase that changes files outside
  its declared write-set has failed.

## How to run each phase

Dispatch phases **sequentially** with the Agent tool (subagent_type
`general-purpose`, run_in_background **false** — you need each result before
continuing). The prompt for each dispatch is exactly:

> Read the file `~/repos/tasks/workspace/prompts/phase-N.md` and execute it
> completely. It is fully self-contained. Follow its Preconditions, Work, and
> Checkpoint sections in order. You are unattended: never ask the user anything.

Do not paraphrase or summarize the phase file into the prompt — the agent must
read the file itself.

## Checkpoints

Each phase, on success, writes `workspace/prompts/state/phase-N.done` containing:

```
phase: N
commit: <workspace git SHA of the phase's final commit>
verified: <one line per verification check, PASS only>
```

On failure it writes `workspace/prompts/state/phase-N.FAILED` with what was
attempted, the exact failing command/output, and repo state (git status).

**Your job between phases:**

1. Verify the `.done` file exists and lists no failures.
2. Verify the commit SHA it names exists: `cd workspace && git cat-file -t <sha>`.
3. Verify `cd workspace && git status --porcelain` is empty (each phase commits
   everything it changes; a dirty tree means the phase is incomplete → FAIL).
4. Run the phase's **spot check** (listed below). If it fails, treat the phase
   as failed even if `.done` exists.
5. Only then dispatch the next phase.

## Phase sequence and spot checks

| Phase | File | Spot check (run yourself) |
|-------|------|---------------------------|
| 0 | `phase-0.md` | `cd workspace && git status --porcelain` empty; `git log -1 --format=%s` mentions the pre-migration commit |
| 1 | `phase-1.md` | `workspace/app/tw.css` exists and is non-empty; `cd workspace && pnpm --filter @tasks/app css:build` exits 0; `grep -c 'tw.css' app/dashboard.html` ≥ 1 |
| 2 | `phase-2.md` | `html/assets/tokens.css` exists; `curl -s localhost:1024/ \| grep -c 'tokens.css'` ≥ 1; `curl -so /dev/null -w '%{http_code}' localhost:1024/assets/tokens.css` = 200 |
| 3 | `phase-3.md` | `grep -c 'class="' workspace/app/views/dashboard.js` > 0 still parses: `node --check workspace/app/views/dashboard.js` (and every other views/*.js) exits 0; `curl -so /dev/null -w '%{http_code}' localhost:1024/` = 200 |
| 4 | `phase-4.md` | `grep -c 'current-tasks.css' workspace/app/*.html` = 0; `app/tw.css` gone (collapsed into `app.css`); `pnpm --filter @tasks/app css:build` exits 0 |
| 5 | `phase-5.md` | screenshots exist under `workspace/prompts/state/screens/` for every page × 2 themes; `phase-5.done` lists a PASS verdict per page |

## Resume behavior

Before starting, list `workspace/prompts/state/`. If `phase-N.done` files
already exist, skip those phases (re-run their spot checks first; if a spot
check fails, delete that `.done` and re-run the phase). If a `.FAILED` file
exists, stop and report — a human decides whether to clear it.

## Final report

When phase 5 completes, write `workspace/prompts/state/RUN-COMPLETE.md`
summarizing: commits per phase, total diff stat
(`git diff --stat <phase-0-sha>..HEAD`), any checks that passed with caveats,
and anything phase 5 flagged as a visual regression that was accepted.
