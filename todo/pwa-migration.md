# Monorepo + React PWA migration

## Context

The repo is currently a single NestJS app (`src/`) that serves 11 hand-written
vanilla-JS views from `public/` via `@nestjs/serve-static`. We want to evolve it
into a **pnpm + Turborepo monorepo** with a **React PWA** web app, where in
production **Nest serves the web build** (single deployable, SPA fallback, no
CORS).

Decisions locked:

- **Orchestrator:** pnpm workspaces + Turborepo (just / Nx rejected for this size).
- **Prod serving:** Nest serves the built web app.
- **Shared types package:** deferred to a later phase (web uses local types first).

Environment: Node v22, pnpm 11.5. No ESLint/Prettier/Jest config and no tests
today. `.gitignore` covers `node_modules/ dist/ *.log .DS_Store .data`. The
current `pnpm-workspace.yaml` only has a (non-standard) `allowBuilds:` key — real
build approval lives in `package.json` `pnpm.onlyBuiltDependencies`, and the
workspace file has no `packages:` key yet.

## Target layout

```
task-manager/
  apps/
    api/      # current Nest app moved here (src/, drizzle/, nest-cli.json, tsconfig, package.json @task-manager/api)
    web/      # new Vite + React + TS PWA (@task-manager/web)
  packages/   # (shared/ added later)
  package.json        # root: private, packageManager pnpm@11.5.0, turbo scripts, engines node>=22
  pnpm-workspace.yaml # packages: [apps/*, packages/*] (+ reconcile build-approval keys)
  turbo.json
  todo/
```

## Phases

### Phase 0 — Monorepo skeleton
- Add `packages: ['apps/*','packages/*']` to `pnpm-workspace.yaml`; reconcile the
  bogus `allowBuilds:` with `onlyBuiltDependencies` (currently in `package.json`).
- Move the Nest app into `apps/api/`: `src/`, `drizzle/`, `nest-cli.json`,
  `tsconfig.json`, and a package `@task-manager/api` carrying the current deps.
- Path checks after the move (the migration's main risk):
  - `apps/api/src/database/database.service.ts` reads the migration at
    `join(__dirname,'..','..','drizzle','0001_init.sql')` — still correct, since
    `drizzle/` moves alongside (`dist/database` → `../../drizzle`).
  - `apps/api/src/main.ts` / `app.module.ts` serve-static `rootPath` is rewritten
    in Phase 3.
- Root `package.json`: `private`, `packageManager`, `engines`, and thin scripts
  delegating to Turbo (`dev`, `build`, `typecheck`, `lint`, `preview`).
- Add `turbo.json` pipeline: `build` (api → `nest build`, web → `vite build`),
  `dev` (persistent, uncached), `typecheck`, `lint`, with `^build` dep ordering.
- Update `.gitignore`: `.turbo/`, `apps/*/dist`, `apps/web/dev-dist`.
- **Verify:** `pnpm install` links the workspace; `pnpm --filter @task-manager/api
  build` succeeds; the api boots and the existing smoke test still passes.

### Phase 1 — Web app scaffold + dev proxy
- `apps/web`: Vite + React + TS. `vite.config.ts` dev proxy `/api/v1` →
  `http://localhost:10000`. Router + layout/nav ported from `public/layout.js`;
  carry the design tokens from `public/app.css`.
- Port `public/api.js` → typed `src/lib/api.ts` fetch client (the `escape()`
  helper is no longer needed once React handles escaping).
- **Verify:** `pnpm dev` runs api + web in parallel; web at :5173 loads and a demo
  view fetches live data through the proxy.

### Phase 2 — PWA enablement
- Add `vite-plugin-pwa` (Workbox): `registerType: 'autoUpdate'`, web app manifest
  (name / icons / theme / `display: standalone`), precache the app shell, and a
  runtime caching strategy for `GET /api/v1/*` (NetworkFirst). Keep mutations
  network-only.
- Add icons + manifest under `apps/web/public/`.
- **Verify:** prod preview is installable; the app shell loads offline; the SW
  updates on redeploy.

### Phase 3 — Nest serves the web build (prod)
- Rewrite `ServeStaticModule.forRoot` in `apps/api/src/app.module.ts` to serve
  `apps/web/dist` (`join(__dirname,'..','..','web','dist')` from `apps/api/dist`),
  with `exclude: ['/api/{*path}']` and SPA index fallback.
- Turbo: the api build depends on the web build so `web/dist` exists first.
- **Verify:** a single `pnpm build`, then run the api only → SPA served at `/`,
  deep links fall back to `index.html`, `/api/v1/*` still served, no CORS.

### Phase 4 — Port views in slices (retire `public/` per view)
- **Slice A (core loop):** Capture, Inbox + clarify modal (conditional regions +
  2-minute "do it now"), Today, Ready. Port the command palette (`Cmd/Ctrl+.`)
  and flash toasts.
- **Slice B:** Projects + Project detail, Waiting, Someday, Tickler.
- **Slice C:** Weekly review wizard (localStorage step persistence), Settings
  (contexts CRUD + thresholds + default context).
- Each ported view deletes its `public/*.html` + `public/views/*.js` counterpart;
  remove `public/` once empty.
- **Verify (per slice):** exercise each flow against the API and confirm parity
  with the current vanilla view (inbox-count badge, stuck-project badge, aging
  sections, etc.).

### Later (separate todo entries)
- `packages/shared`: API response/DTO types (reuse the DTO enums and
  Drizzle-inferred shapes) consumed by `apps/web`.
- ESLint + Prettier configs; Vitest (web) + Jest (api) test setup.
- Fix the `recurrence` 400 gap.

## Risks / watch-items
- DatabaseService + serve-static relative paths after the move (Phase 0 / 3).
- The SW must not serve stale API mutations — restrict runtime caching to GET.
- `serve-static` must `exclude` `/api/*` or it can shadow API routes / SPA fallback.
