# Project TODO Index

Tracker for cross-cutting initiatives. Each entry links to a detailed doc.

## Active
- [ ] Deploy to **tasks.galileopy.com** — generic nginx + systemd stencil in
  [`deploy/`](../deploy/README.md), wired API-only in `deploy/envs/prod.env`.
  Server-side steps tracked in the "Deploy tasks.galileopy.com" project.
- [ ] [Monorepo + React PWA migration](./pwa-migration.md) — convert to a
  pnpm + Turborepo monorepo, add a Vite React PWA, and have Nest serve the build
  in production. Tracked + dogfooded via the "React PWA migration" project.
  **Phases 0–4 complete** (monorepo, web scaffold, PWA, Nest-serves-build, all views
  ported + cleanup pass) on branch `feat/react-pwa-migration` — build + boot green,
  `public/` deleted. **Only the push/PR decision remains** (branch not pushed; `main`
  untouched). [Phase 4 plan](./phase-4-view-porting.md); state in
  [`handoff.md`](../handoff.md).

## Backlog / follow-ups
- [ ] [Task sequencing & dependency linking](./task-dependencies.md) — `task_dependency`
  join table; readiness skips tasks with unfinished blockers; `link_dependency` /
  `make_sequence` tools.
- [ ] Add GTD `reference` as a first-class clarify outcome (status) — non-actionable
  keep-but-never-do, distinct from someday/dropped. (Captured to inbox.)
- [ ] Shared types package (`packages/shared`) — API response/DTO types reused by
  the web app (deferred; see the "Later" phase in pwa-migration.md).
- [ ] `recurrence` write should return 400 instead of being silently stripped by
  the global ValidationPipe (pre-existing; validate before the pipe whitelists it).
- [ ] Tooling baseline: ESLint + Prettier configs and a test runner (Vitest for
  web, Jest for api) — none exist today.
- [ ] [Offline writes](./offline-writes.md) — outbox + client-generated UUIDs +
  persisted read cache (beyond Phase 2's read-only caching). Store decision open
  (TanStack-persist vs WatermelonDB; not PouchDB). `someday` on the "React PWA
  migration" project.

## Done
- [x] [MCP interface](./mcp-interface.md) — Streamable HTTP MCP server at `/mcp`,
  full **API↔MCP parity (21 tools)** + 3 workflow prompts + server instructions.
  Tracked + dogfooded via the "MCP ↔ API parity" project.
- [x] Typed DB layer via Drizzle ORM (branch `refactor/drizzle-orm`).
- [x] Frontend: shared `escape()` helper + closed escaping gaps.
- [x] Backend dead-code cleanup.
