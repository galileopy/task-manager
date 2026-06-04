# Handoff — React PWA migration (resume from a fresh session)

**Branch:** `feat/react-pwa-migration` (NOT pushed; `main` untouched at `43cdd67`).
**Goal:** convert the single NestJS app into a pnpm+Turborepo monorepo with a Vite
React **PWA**, where Nest serves the build in prod. Structured so a future React
Native app can reuse the core. Full plan: `todo/pwa-migration.md`.

## Status — Phases 0–4 DONE (migration complete; not pushed)

| Phase | What | Commit |
|---|---|---|
| 0 | Monorepo: pnpm+Turbo, Nest → `apps/api` | `fd255ca` |
| 1 | `apps/web` Vite+React+TS scaffold, dev proxy, typed `api.ts` | `41b4e28` |
| — | root `pnpm dev` runs api+web (turbo) | `99dd9af` |
| — | pin node 22.18.0 + pnpm 11.5.0 (`.nvmrc`, engines) | `b66d86d` |
| 2 | PWA via `vite-plugin-pwa` (manifest, icons, NetworkFirst GET) | `ca007ad` |
| 3 | Nest serves `apps/web/dist` (SPA fallback, exclude api/health/mcp) | `b6162c2` |
| 4 | **All views + shared infra ported; `apps/api/public/` deleted** | `7930e7d`→`3f05170` |

### Phase 4 — what shipped
All 9 remaining views ported to `apps/web/src/views/` + shared infra in
`apps/web/src/components/`: `ToastProvider`/`useToast`+`useAction` (Toast.tsx),
`Modal`, `ClarifyModal`, `CommandPalette` (Cmd/Ctrl+.), `EmptyState`; helpers
`lib/format.ts` (ageOf/ageShort/formatDate) and `lib/events.ts` (inbox-badge
refresh bus). `api.ts`/`types.ts` extended (context CRUD, weekly report, settings,
ProjectStatus). Legacy `apps/api/public/` deleted entirely. `pnpm build` green;
verify-boot serves SPA + deep links + `/api/v1` + manifest (throwaway DB/port).

### Phase 4 — cleanup pass DONE
- `/react:react` (branch vs main): magic-strings promoted `TaskStatus`/`Energy`/
  `ProjectStatus` unions to `as const` value objects in `types.ts`; the two repetitive
  findings were resolved into shared components — compound `<TaskRow>`, and
  `<AsyncResource>` + `<List>` (+ `<Loading>`) composed inline across all list/async
  views. Convention saved to project memory (`web-compose-shared-primitives`).
- `/clean:review` (same branch, scoped to `apps/web/src` — `apps/api/**` is a Phase-0
  relocation, not authored here): no-op; code already follows the Stepdown rule.
- Dogfood task `3f47afa7…` marked **done**.

### Only remaining decision: push / PR
Branch `feat/react-pwa-migration` is complete and green but **NOT pushed**; `main`
untouched. Next session (or now): decide with the user whether to push + open a PR.

## Repo layout now
```
apps/api/    @task-manager/api — Nest (src, drizzle, public[legacy, unserved], dist)
apps/web/    @task-manager/web — Vite React PWA
  src/lib/api.ts      typed fetch client (port of public/api.js)
  src/lib/types.ts    Task/TodayResponse/InboxResponse/Project/Context (extend as needed)
  src/components/      Layout (nav + inbox badge), Placeholder
  src/views/           Capture (/) + Today (/today) DONE; rest = Placeholder
  vite.config.ts       dev proxy /api → :10000; VitePWA config
  public/              PWA icons (placeholder "TM" art — swap for real)
package.json   root — turbo scripts, packageManager pnpm@11.5.0, engines pinned
turbo.json     build/dev/start/typecheck; api#build depends on web#build
pnpm-workspace.yaml   packages apps/*,packages/*; allowBuilds: better-sqlite3,@nestjs/core,esbuild
```

## How to run / build / verify
- **Dev (UI + live data):** `pnpm --filter @task-manager/web dev` → http://localhost:5173
  (may bump to 5174 if taken). Proxies `/api` to the backend on `:10000`.
- **Full prod-like (installable PWA + API, one process):** `pnpm build` then
  `node apps/api/dist/main.js` → serves SPA + `/api` + `/mcp` on `:10000`.
- **Typecheck:** `pnpm --filter @task-manager/web typecheck` (web), `... api typecheck`.
- **Phase 4 per-view loop & cleanup:** in `todo/phase-4-view-porting.md`.

## Views left to port (`apps/api/public/views/`, line counts)
ready(60), inbox(176 — clarify modal), someday(37), tickler(42), waiting(47),
projects(59), project-detail(58), review(117 — wizard, localStorage step),
settings(91). Plus shared infra: **toasts** (replace `flash()`) and **command palette**
(`palette.js`116 + `commands.js`13, `Cmd/Ctrl+.`). Source HTML in `apps/api/public/*.html`
holds the `<template>` row markup each view clones.

## After porting: run the cleanup skills over the branch
1. `/react:react` — scope "branch vs main", `feat/react-pwa-migration`. Per-file
   component→hooks→jsx→magic-strings; keeps its own `react-tracker.md`.
2. `/clean:review` — same branch; function stepdown / unit-tests / magic-strings.
Both make their own commits; typecheck + build after.

## LANDMINES (hit this session — avoid re-learning)
- **Shell cwd persists** after a `cd` inside a Bash command. A `cd apps/api` in one
  call made later `ls`/file checks read the wrong dir and looked like git corruption
  (it wasn't). **Always use absolute paths**, or `cd` to repo root first.
- **The `.data` SQLite** is resolved at `process.cwd()/.data` (`database.service.ts`).
  - For verify-boots, ALWAYS pass a throwaway `DB_PATH=/tmp/x.sqlite` + a spare `PORT`.
  - Prod is safe: systemd `WorkingDirectory` stays `APP_DIR`, so `.data` is unchanged
    even though the binary moved to `apps/api/dist/main.js` (deploy `EXEC_START` updated).
- **A stale backend runs on `:10000`** (pre-`43cdd67`, its `/health` 404s). It holds
  your REAL task data AND backs the task-manager MCP server. Do NOT kill it casually;
  do NOT start a second writer against the same `.data`.
- **serve-static SPA fallback:** do NOT set `serveRoot: '/'` — it builds the fallback
  route as `'//*'` and deep links 404. Omit it → `app.get('*')` works. (app.module.ts)
- **Express 4** (platform-express 10): exclude syntax is `'/api/(.*)'`, NOT the
  Express-5 `'/api/{*path}'` the original plan drafted.
- **pnpm 11** approves build scripts via `allowBuilds:` in `pnpm-workspace.yaml`
  (not `onlyBuiltDependencies`). New native/postinstall deps need adding there.
- **Vite PWA SW is off in dev** (`devOptions.enabled:false`) — test install/offline
  via `vite preview` or the built Nest app, not the dev server.

## Dogfood tracking convention
Dev work is tracked INSIDE this app via the task-manager MCP tools. Project
"React PWA migration" = `6f92ab8c-6056-46cd-80a4-d93035f547fd`. Execution status
reuses the **`waiting`** state (no in-progress); mark `done` when finished. Phases 0–3
are `done`; Phase 4 = the `next` task `3f47afa7-9c78-4df5-b847-e149f35bf40e`
("Phase 4 — Port views in slices"). Offline-writes is a `someday` follow-up
(`todo/offline-writes.md`).

## Done = all views ported, `apps/api/public/` deleted, both skills run, branch builds
green (`pnpm build` + boot serves SPA). Then decide on push/PR with the user.
