# Project TODO Index

Tracker for cross-cutting initiatives. Each entry links to a detailed doc.

## Active
- [ ] [Monorepo + React PWA migration](./pwa-migration.md) — convert to a
  pnpm + Turborepo monorepo, add a Vite React PWA, and have Nest serve the build
  in production.

## Backlog / follow-ups
- [ ] Shared types package (`packages/shared`) — API response/DTO types reused by
  the web app (deferred; see the "Later" phase in pwa-migration.md).
- [ ] `recurrence` write should return 400 instead of being silently stripped by
  the global ValidationPipe (pre-existing; validate before the pipe whitelists it).
- [ ] Tooling baseline: ESLint + Prettier configs and a test runner (Vitest for
  web, Jest for api) — none exist today.

## Done
- [x] Typed DB layer via Drizzle ORM (branch `refactor/drizzle-orm`).
- [x] Frontend: shared `escape()` helper + closed escaping gaps.
- [x] Backend dead-code cleanup.
