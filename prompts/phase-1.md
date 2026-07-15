# Phase 1 — Tailwind tooling (coexistence-safe)

Install Tailwind v4 CLI tooling for `@tasks/app` and produce a **separate**
built stylesheet `app/tw.css` that coexists with the hand-written `app/app.css`.
Nothing visual changes in this phase — `tw.css` is linked but contributes only
tokens/utilities that no markup uses yet.

Context you need:
- `workspace/` is a pnpm workspace and its own git repo. The app
  (`workspace/app/`) is plain static HTML/ESM, served by `@tasks/server`
  (express, launchd service on `localhost:1024`). There is deliberately **no
  runtime build step** — the Tailwind CLI runs at dev time and its output is
  **committed**.
- Markup is generated both in `app/*.html` and as template strings in
  `app/views/*.js` — the Tailwind scanner must cover both.
- Never restart the launchd service.

## Preconditions (check first; FAIL if any is false)

1. `workspace/prompts/state/phase-0.done` exists.
2. `cd ~/repos/tasks/workspace && git status --porcelain` is empty.
3. `pnpm --version` succeeds and Node ≥ 22 (`node --version`).
4. `curl -so /dev/null -w '%{http_code}' localhost:1024/` = 200.
5. `workspace/app/tw.css` does not exist yet.

## Work

All paths relative to `~/repos/tasks/workspace`.

1. **Install** (dev dep in the app package):
   `pnpm --filter @tasks/app add -D tailwindcss @tailwindcss/cli`
   Verify the resolved tailwindcss major version is 4 (`pnpm --filter @tasks/app list tailwindcss`).
   If pnpm cannot reach the registry: FAIL (offline — do not vendor).
2. **Input file** `app/tailwind.src.css`:
   ```css
   @import "tailwindcss";

   /* Scan both static pages and the JS-template markup in views/. */
   @source "./*.html";
   @source "./views/*.js";
   @source "./base.js";
   @source "./commands.js";
   ```
   Note: Tailwind v4 is CSS-first — there is NO `tailwind.config.js`. Do not
   create one.
3. **Preflight decision (pre-made):** leave Preflight ON in `tw.css` output but
   it must load **before** `app.css` in every page so existing rules win during
   coexistence. If visual smoke check (step 6) shows the app shell broken by
   Preflight anyway, switch to importing only
   `@layer theme, base, components, utilities;` + `@import "tailwindcss/theme" layer(theme);`
   + `@import "tailwindcss/utilities" layer(utilities);` (i.e. drop preflight)
   and re-verify. Record which branch you took in the checkpoint.
4. **Scripts** in `app/package.json`:
   ```json
   "scripts": {
     "css": "tailwindcss -i tailwind.src.css -o tw.css --watch",
     "css:build": "tailwindcss -i tailwind.src.css -o tw.css --minify"
   }
   ```
5. **Build once:** `pnpm --filter @tasks/app css:build` — must exit 0 and
   produce a non-empty `app/tw.css`.
6. **Link it** in ALL 13 pages (`app/*.html`), inserted **between**
   `/assets/index.css` and `/app.css`:
   `<link rel="stylesheet" href="/tw.css" />`
   Order matters: index.css → tw.css → app.css (existing hand-written rules
   must still win).
7. **Smoke check** with the playwright-headless MCP tools (browser_navigate →
   `http://localhost:1024/`, browser_snapshot, browser_take_screenshot):
   - Page renders: sidebar nav present, capture form present, task list or
     empty-state present.
   - `browser_console_messages` shows no new 404s (in particular `/tw.css`
     must be 200 — check with curl too).
   - Repeat for `/inbox.html` and `/settings.html` (representative pages).
   - Screenshot `/` into `prompts/state/screens/phase1-dashboard.png` for the
     record.
8. **Housekeeping:** ensure `node_modules` is git-ignored in `workspace/`
   (check `.gitignore`; add if missing). `tw.css` and `pnpm-lock.yaml` ARE
   committed.
9. **Commit** (one command at a time, no `&&`):
   - `git add -A`
   - `git commit -m "Tailwind v4 tooling: tailwind.src.css -> committed tw.css, linked on all pages (coexists with app.css)"`

## Checkpoint

Write `prompts/state/phase-1.done`:

```
phase: 1
commit: <sha>
verified: tailwindcss v4 installed PASS
verified: css:build exit 0, tw.css non-empty PASS
verified: 13/13 pages link /tw.css between index.css and app.css PASS
verified: GET /tw.css 200 PASS
verified: dashboard/inbox/settings render, no console 404 PASS
preflight: <on|off — which branch of step 3 you took>
```

On failure write `phase-1.FAILED` (failing step, command output, git status)
and `git checkout -- .` any partial changes so the tree is clean for a re-run
(new untracked files: delete them; but never delete `node_modules` created by
a successful install).
