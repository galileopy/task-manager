# Agent Orchestration — Design

A queue-driven system for handing coding work to autonomous Claude workers. Work is
captured as Taskwarrior tasks via the local `tasks` MCP; a single orchestrator refines
each task into a brief and dispatches it to a `claude` session running in its own tmux
pane. Workers drive existing skills (`/flow:run`, `/mr:*`, `/refactor:review`), signal
their state back through the MCP, and never mark their own work done — completion is the
user's call.

This document is the source of truth for the contract and the state machine. It reflects
four locked design decisions (see **Decisions** at the end).

## Roles

- **Producer** — anything that enqueues work: you, this session, or another agent. One
  MCP call (`add_agent_task`) drops a task in the queue.
- **Orchestrator** — a single long-lived Claude session (`/loop`, self-paced). Reads the
  queue, refines tasks into briefs, dispatches workers to tmux, reaps finished ones,
  spawns chained continuations. Holds no code-editing responsibility.
- **Worker** — a per-task `claude` session in a tmux pane. Does one phase of one task,
  drives the relevant skills, and reports state back via the MCP. Fresh context each time.

## State machine

Every queued task carries `+agent` (membership, set once). Its lifecycle state is a
single **managed tag** on top of that, swapped only through `set_agent_state`:

```
        producer            orchestrator        orchestrator
        add_agent_task       (refine)            (dispatch)
   · ─────────────────▶ queued ─────▶ refined ─────────▶ working
                                                            │
                          ┌─────────────────────────────────┼─────────────────┐
                          │ worker                          │ worker           │ worker
                          ▼                                 ▼                  ▼
                        review                            blocked            handoff
                          │                                 │                  │
              you / orch  │                     you (unblock)│      orchestrator│ (spawn continuation)
                          ▼                                 ▼                  ▼
                        done                          refined/working    (new task) + done
```

| From | To | Driver | `set_agent_state` effect |
|------|----|--------|--------------------------|
| — | `queued` | producer | `+agent +queued` (via `add_agent_task`) |
| `queued` | `refined` | orchestrator | `-queued +refined`; write brief file |
| `refined` | `working` | orchestrator | `-refined +working`; `start_task`; spawn tmux |
| `working` | `review` | **worker** | `-working +review`; `stop_task` |
| `working` | `blocked` | **worker** | `-working +blocked`; `stop_task` |
| `working` | `handoff` | **worker** | `-working +handoff`; `stop_task` |
| `review` | `done` | **you / orchestrator-on-approval** | `-review +done`; `complete_task` |
| `handoff` | `done` | orchestrator (after spawning child) | `-handoff +done`; `complete_task` |
| `blocked` | `refined` | you (after unblocking) | `-blocked +refined` |

**Invariants** the MCP enforces (why the enum, not raw tags):
- Exactly one managed-state tag at a time — `set_agent_state` removes the current one.
- `working` ⇒ native `start` set; leaving `working` ⇒ `stop`. The pair can't drift.
- `done` ⇒ native `complete`. A worker **cannot** reach `done` — it only ever emits
  `review` / `blocked` / `handoff`. This is the "completion is the user's call" guarantee.

## MCP contract changes

Three additions to the `tasks` MCP (we own it — `workspace/mcp/`). All three lean on the
existing `TaskService`; no new Taskwarrior-invocation code.

### `add_agent_task(spec)` — structured enqueue
```
{
  description: string,          // required
  project?, priority?, due?,    // as today
  tags?: string[],              // extra tags beyond +agent +queued
  annotations?: {               // each written as a "key:value" annotation
    repo?, context?, mr?, branch?, epic?, phase?
  },
  brief?: string                // optional inline brief; else the refiner writes one
}
```
Creates the task, applies `+agent +queued`, writes each annotation, returns the uuid.

### `set_agent_state(uuid, state)` — the state machine
`state ∈ {queued, refined, working, review, blocked, handoff, done}`. Maps to the tag
swap + `start`/`stop`/`complete` per the table above. Single source of truth for legal
transitions.

### `modify_task(uuid, {addTags?, removeTags?, ...attrs})` — raw escape hatch
Thin wrapper over the existing `TaskService.modify` (line 120), for anything off the
state machine (ad-hoc tags, setting `depends`, `due`, etc.).

**Required tweak:** `MODIFY_ATTRS` (TaskService.mjs:17) does not currently include
`depends`. Add it — the chain ordering (below) needs `depends:<uuid>`.

## Annotation key convention

All round-trip through `list_tasks` (it returns full export objects minus `id`, so
`annotations` come back). Keys:

| Key | Meaning | Written by |
|-----|---------|------------|
| `repo:` | target repo name → resolves to worktree path for `-c` | producer |
| `context:` | one-liner / link the refiner expands | producer |
| `brief:` | path to the refined brief file | orchestrator |
| `tmux:` | worker session name (`taskqueue-<short>`) | orchestrator |
| `mr:` | `<repo>!<iid>` once the MR exists | worker |
| `branch:` | git branch (stable chain key, exists before the MR) | worker |
| `epic:` | slug grouping all tasks for one body of work | producer/orchestrator |
| `phase:` | `specify` \| `implement` \| `review` | orchestrator |
| `result:` | one-line summary or MR URL | worker (at `review`) |
| `blocked:` | reason | worker (at `blocked`) |
| `handoff:` | `phase=<next> reason=<...>` | worker (at `handoff`) |

The **brief itself** lives in a file (`.agent/briefs/<short>.md`), never crammed into an
annotation — annotations are one-liners.

## Brief template

Every brief = a fixed **preamble** + a **phase block**. The preamble teaches the worker
the reporting protocol (it is its own reap mechanism):

> You are working Taskwarrior task `<uuid>`. Report state ONLY via the tasks MCP:
> `set_agent_state(uuid,"review")` when the MR is green and ready for human review, with
> `annotate_task(uuid,"result:<summary|mr-url>")`;
> `set_agent_state(uuid,"blocked")` + `annotate_task(uuid,"blocked:<reason>")` if you
> cannot proceed; if you are running low on context, `annotate_task(uuid,"handoff:
> phase=<next> reason=context")` then `set_agent_state(uuid,"handoff")`.
> **Never mark the task done.**

The phase block is chosen by the refiner:

| `phase` | Pipeline the brief instructs |
|---------|------------------------------|
| `specify` | `/flow:spec` (or `/ticket:specify`) — deep requirement gathering with repo context |
| `implement` | `/flow:run <ticket>` — Plan→Implement→QA→Publish (opens MR)→Monitor |
| `review` | `/mr:follow-up` → `/refactor:review` → `/mr:monitor` until green → `/mr:deep-dive` → `set_agent_state review` |

The refiner runs `specify` as its *own* task when requirements are thin; otherwise it
goes straight to `implement`.

## Dispatch mechanics

Session key: **`taskqueue-<short-uuid>`**. Detached session booted straight into Claude
with the brief submitted (sidesteps the "type into a TUI that isn't ready" race):

```bash
# orchestrator/dispatch.sh <short-uuid> <repo-path> <brief-file>
set -euo pipefail
UUID="$1"; DIR="$2"; BRIEF="$3"; SESS="taskqueue-${UUID}"

tmux has-session -t "$SESS" 2>/dev/null && { echo "already up: $SESS"; exit 0; }  # idempotent

PROMPT="Read the brief at ${BRIEF} and do the work. Follow its state-reporting protocol exactly."

# Phase 1: bypass so a worker can never hang on a permission prompt (see Permissions).
tmux new-session -d -s "$SESS" -c "$DIR" -e "TASKQUEUE_UUID=${UUID}"
tmux send-keys  -t "$SESS" -l "claude --dangerously-skip-permissions $(printf %q "$PROMPT")"
tmux send-keys  -t "$SESS" Enter    # separate event — NOT part of -l, or it types "Enter"
echo "dispatched $SESS in $DIR"
```

Gotchas baked in: `-l` sends the prompt **literally** (so `!`, `;`, `-` aren't parsed as
key names); the `Enter` is a **separate** `send-keys`; `TASKQUEUE_UUID` is exported into
the session env so the Phase-2 self-block hook knows which task to tag.

Steering a live worker (multi-turn): `tmux send-keys -t taskqueue-<short> -l "<msg>"`
then `Enter`. Watching: `tmux attach -t taskqueue-<short>`. Listing only ours:
`tmux ls | grep '^taskqueue-'`.

## MR chaining

Multiple focused tasks, fresh context each, one MR — the specify→implement→review case.
Link key is the **branch** (stable before the MR); `epic:` groups the set; `phase:`
labels each; native `depends:<uuid>` orders them so a continuation can't dispatch until
its predecessor lands.

Two triggers (**both**, per the locked decision):

- **Planned (orchestrator).** On `review → done` approval, the orchestrator checks the
  epic's phase plan; if a next phase remains, `add_agent_task(phase=next, epic, branch,
  depends=<this>)`.
- **Unplanned (agent).** A worker low on context emits `handoff: phase=<same>
  reason=context` + `set_agent_state handoff`. The orchestrator spawns a **same-phase**
  continuation, `depends=<this>`.

**Dedup:** before spawning, the orchestrator checks for an existing child
(`list_tasks(project/epic)` with a matching `depends`) so re-processing a `handoff`/
`done` task can't double-spawn.

## Permissions (phased)

- **Phase 1 (now): prove the loop.** Workers run `--dangerously-skip-permissions` so
  nothing can hang. You watch panes by cycling `tmux attach`. Blast radius contained by
  running workers in git worktrees and by monitoring.
- **Phase 2 (after the loop is trustworthy): harden.** Workers run `--permission-mode
  acceptEdits` + a per-repo `.claude/settings.json` allowlist covering the git/glab/gh
  calls `/flow:run` actually makes (tune from watching Phase-1 runs). Plus a **PreToolUse
  hook**: on a call the allowlist doesn't cover, instead of prompting (→ hang) it sets
  `+blocked`, annotates `blocked: needs permission for <tool>`, and denies the call —
  using `$TASKQUEUE_UUID` from the session env. This is the deterministic version of
  "detect the block and notify before requesting permission": Claude can't *predict* a
  gate, but the hook *is* the gate.

## Transcript index

`.agent/transcripts.json` — **pointers, not content**:
```
{ "<uuid>": { session_file, tmux, repo, phase, branch, started, ended, final_state } }
```
`session_file` is the path to the worker's `~/.claude/projects/<slug>/<id>.jsonl` (found
as the newest jsonl under the repo's project dir just after dispatch). **Auto-clean:** on
a maintenance tick, drop entries whose task is `done` and older than N days (default 14).

## Orchestrator loop (one tick)

Runs as a `/loop` Claude session. Per tick, in order:

1. **Reap.**
   - `list_tasks(tag:"review")` → surface each to the user (with `result:`); do **not**
     auto-complete.
   - `list_tasks(tag:"blocked")` → surface to the user.
   - `list_tasks(tag:"handoff")` → for each without an existing child: spawn continuation
     (chaining rules), record transcript pointer, `kill-session`, then `set_agent_state
     done` on the handed-off task.
   - For tasks the user has approved: `set_agent_state done`, capture transcript pointer,
     `kill-session`.
2. **Refine.** Pick the top `queued` task (by urgency, no unmet `depends`) → build
   `.agent/briefs/<short>.md` (preamble + phase; optionally a `/flow:spec` sub-task) →
   `set_agent_state refined`.
3. **Dispatch.** Pick the top `refined` task (no unmet `depends`), respecting a
   max-concurrency cap (default 3 live workers) → `set_agent_state working` →
   `dispatch.sh` → record transcript pointer.
4. Yield until the next tick.

## Build order

1. **MCP tools** — `add_agent_task`, `set_agent_state`, `modify_task`; add `depends` to
   `MODIFY_ATTRS`. Restart the stdio server (`claude mcp`) and the launchd HTTP service.
2. **`dispatch.sh`** + `.agent/` layout (`briefs/`, `transcripts.json`).
3. **Orchestrator `/loop` prompt** — the tick above.
4. **Brief templates** — preamble + the three phase blocks.
5. **Phase-1 trial** across a couple of real tickets, watching panes.
6. **Phase-2 hardening** — allowlist + PreToolUse self-block hook.

## Decisions (locked)

1. **State API:** `set_agent_state(enum)` owns the machine; `modify_task` is the raw
   escape hatch. State machine lives in the MCP, not the orchestrator prompt.
2. **Chaining:** both triggers — orchestrator plans phase transitions on approval; agents
   raise `handoff` when context fills.
3. **Permissions:** bypass first to prove the loop, then `acceptEdits` + allowlist +
   PreToolUse self-block hook.
4. **tmux prefix:** `taskqueue-`.

## Open items (Phase 2+)

- Allowlist contents — derive empirically from Phase-1 pane transcripts.
- Whether `epic:` phase plans are declared up front (producer) or inferred by the refiner.
- Concurrency cap tuning and per-repo worktree management for parallel workers.
- Recovery for a worker that dies without emitting any state (orchestrator timeout → mark
  `blocked`).
