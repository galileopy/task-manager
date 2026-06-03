# Phase 4 — Port views to React (one file at a time)

Part of the [React PWA migration](./pwa-migration.md). Phases 0–3 are done (monorepo,
web scaffold, PWA, Nest-serves-build). This phase ports the remaining vanilla views
in `apps/api/public/` to React in `apps/web/`, **one file per commit**, then runs a
cleanup pass with the `react` + `clean` skills.

Already ported in Phase 1: **Capture** (`/`) and **Today** (`/today`). The rest render
a `Placeholder` until ported (see `apps/web/src/App.tsx`).

## Per-view loop (repeat for each file)

1. **Read** the source: `apps/api/public/views/<v>.js` + its `apps/api/public/<v>.html`
   (the HTML carries the DOM structure / `<template>` rows the JS clones).
2. **Create** `apps/web/src/views/<View>.tsx` (+ extract components/helpers as needed).
   Use the typed client `apps/web/src/lib/api.ts` and `lib/types.ts` (extend types as
   each view needs fields). React owns escaping — drop the `escape()` calls.
3. **Wire the route** in `apps/web/src/App.tsx`: replace the view's `<Placeholder>` with
   the real component.
4. **Typecheck:** `pnpm --filter @task-manager/web typecheck`.
5. **Verify against live API** — easiest via the dev server (proxies to the running
   backend): `pnpm --filter @task-manager/web dev`, exercise the flow in the browser.
6. **Retire the vanilla counterpart:** delete `apps/api/public/<v>.html` and
   `apps/api/public/views/<v>.js` (already unserved since Phase 3, so this is cleanup).
7. **Commit:** `feat(web): port <view> view to React`.

## Shared infrastructure (port early — most views depend on it)

- **Toasts** → `apps/web/src/components/Toast.tsx` — a context/provider + `useToast()`
  hook replacing `flash()` from `api.js`. Mount the provider in `App.tsx`. Needed by
  complete/clarify/drop flows across views.
- **Command palette** → `apps/web/src/components/CommandPalette.tsx` from
  `public/palette.js` + `public/commands.js` (116 + 13 lines). `Cmd/Ctrl+.` hotkey,
  fuzzy filter, arrow/enter nav; uses router `navigate()` for `href` commands and a
  `clarify-first` action (jump to first inbox item). Mount once in `Layout`.

## Order (by slice, simplest-first within each)

**Slice A — core loop**
1. Toasts (infra)
2. `ready.js` (60) → Ready/Engage — context/energy/time filters + complete.
3. `inbox.js` (176) → **Inbox + clarify modal** — the big one. Conditional regions per
   outcome (next/waiting/someday/done/dropped), `waiting_on` required for waiting,
   2-minute "do it now" → complete. Extract `ClarifyModal` as its own component.
4. Command palette (infra)

**Slice B — organize**
5. `someday.js` (37) → Someday/Maybe
6. `tickler.js` (42) → Tickler (deferred / `defer_until`)
7. `waiting.js` (47) → Waiting (blocked / `waiting_on`)
8. `projects.js` (59) → Projects (list + stuck flag + create)
9. `project-detail.js` (58) → Project detail (`/projects/:id`) — tasks + next action.

**Slice C — reflect / setup**
10. `review.js` (117) → Weekly review **wizard** — multi-step, persists step in
    `localStorage`; aggregates stuck projects + aging items from `api.weekly()`.
11. `settings.js` (91) → Settings — contexts CRUD + thresholds + default context.

## Finish

- Once every view is ported, delete the now-empty `apps/api/public/` entirely
  (`api.js`, `layout.js`, `palette.js`, `commands.js` are all superseded). Confirm the
  api build + boot still serve the SPA (serve-static points at `apps/web/dist`, not
  `public/`, so removal is safe).
- **Cleanup pass — run both skills over the branch:**
  - `/react:react` — scope “branch compared to main”, `feat/react-pwa-migration`.
    Runs component → hooks → jsx → magic-strings per `.tsx`, with its own tracker.
  - `/clean:review` — same branch; clean-code pass (function stepdown, unit-tests,
    magic-strings) across changed files.
  - Each produces its own commits. Typecheck + a build after.
- Mark the Phase 4 task `done` in the tracker (project `6f92ab8c`); update
  `todo/index.md`.

## Notes / gotchas (see handoff.md for the full list)
- Verify-boots must use a throwaway `DB_PATH` + spare port — never relaunch the api
  from `apps/api/` (cwd changes the `.data` location) and don't kill the `:10000`
  instance (it holds real data + backs the MCP server).
- After any `cd` in a shell command, the cwd persists — use absolute paths.
