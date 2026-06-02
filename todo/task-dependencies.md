# Task sequencing & dependency linking

## Context

Today a project's "next action" is just the *oldest* `next`-status task in it, and
readiness (`getReady` / `getToday.ready`) is `status='next'` AND `available()`
(not deferred). There is no way to say "task B can't start until task A is done."
GTD sequential projects (do one action, then the next) can't be modeled.

We want **task dependency linking**, of which **sequencing is the linear special
case** (a chain A→B→C is just B-depends-on-A, C-depends-on-B). Readiness is
already *computed*, so this is a localized change, not a status-machine rewrite.

## Decisions locked

- **Storage:** a `task_dependency` join table (not a JSON column) — proper edges,
  FK integrity, cheap bidirectional queries.
- **Sequencing:** per-task explicit dependencies (the general primitive), with a
  `make_sequence([...])` convenience that chains a list. No project-level
  `sequential` flag for now (can be added later as sugar over this).
- **No new task status.** "blocked" is *derived*, like "ready" already is. The
  three independent "not ready" reasons coexist: deferred (`defer_until`), waiting
  (external, `status='waiting'`), blocked (internal dep, new).

## Schema

New table + reverse-lookup index. Plain-SQL migration `drizzle/0002_task_dependency.sql`
applied on boot (matching the existing convention — NOT drizzle-kit), plus the
table in `src/database/schema.ts`.

```sql
CREATE TABLE task_dependency (
  task_id       TEXT NOT NULL REFERENCES task(id),
  depends_on_id TEXT NOT NULL REFERENCES task(id),
  owner_id      TEXT NOT NULL DEFAULT 'local',
  created_at    TEXT NOT NULL,
  PRIMARY KEY (task_id, depends_on_id)
);
CREATE INDEX idx_task_dependency_depends_on ON task_dependency(depends_on_id);
```

Row `(B, A)` means **B depends on A** → B is blocked until A is `done`/`dropped`.

## Readiness — the one behavioral change

A `next` task is *ready* only when it has no unfinished blocker. Add this
`NOT EXISTS` to the three readiness sites (`getReady`, `getToday.ready`, project
`next_action`/`stuck`):

```sql
AND NOT EXISTS (
  SELECT 1 FROM task_dependency d
  JOIN task dep ON dep.id = d.depends_on_id
  WHERE d.task_id = task.id
    AND dep.status NOT IN ('done','dropped')
)
```

Completing/dropping a blocker auto-unblocks dependents with **no extra writes**
(readiness recomputed live).

## Service

Methods on `TaskService` (readiness queries already live there):

- `link(taskId, dependsOnId)` — validate both exist/owned; reject self-link;
  **reject if the edge would form a cycle** (DFS from `dependsOnId` looking for
  `taskId`); idempotent on PK conflict. Emits `dependency_added`.
- `unlink(taskId, dependsOnId)` — delete; emits `dependency_removed`.
- `dependencies(taskId)` / `dependents(taskId)` — blockers / what it blocks.
- `makeSequence(ids[])` — link each id to its predecessor.

Read shape: `get_task`/`findOne` gain derived `blocked: boolean` and
`blocked_by: [{id,title,status}]`. List endpoints carry the lightweight `blocked`
flag only (avoid N+1).

## MCP surface

- `link_dependency` (task_id, depends_on_id)
- `unlink_dependency` (task_id, depends_on_id)
- `make_sequence` (task_ids: string[])
- `get_task` (id) — needed to see dep/blocked state

`get_ready` / `get_today` change server-side automatically (no new params).

## Edge cases / notes

- Cross-project deps are allowed (strictly more general; "blocked by a task
  elsewhere" is real).
- A blocked task is still `status='next'` — it just doesn't surface as ready, so
  clarify is untouched.
- `dropped` counts as resolved (there is no hard delete).
- `waiting` (external) and `blocked` (internal dep) are distinct; a task can be both.

## Verify

1. `make_sequence([A,B,C])`; confirm only A is in `get_ready`.
2. `complete_task(A)`; confirm B is now ready, C still blocked.
3. `link_dependency` that closes a cycle → rejected.
4. `get_task(B)` shows `blocked:true`, `blocked_by:[A]` before A is done.

## Risks / watch-items

- The `NOT EXISTS` must land in **all three** readiness sites or behavior diverges.
- Cycle check must run before insert, including transitive cycles.
- Derived `blocked_by` on list endpoints would be N+1 — keep it to single-task reads.
