# Phase 2 — Decouple index.css + theme bridge

Two jobs, both structural, still no visual change intended:

**A.** Split the shared `~/repos/tasks/html/assets/index.css` (298 lines) into
`tokens.css` (design tokens + theme switching, shared) and the remainder
(components/base, used by BOTH the app and the `html/` Workbench docs site).
The app stops depending on `index.css` for components.

**B.** Bridge the tokens into Tailwind (`@theme`) and make `dark:` key off
`data-theme` instead of the media query.

Context:
- `index.css` currently holds: `:root` Solarized tokens (`--bg`, `--fg`,
  `--accent`, `--sp-1..8`, `--r-0..4`, …), a `prefers-color-scheme: dark`
  block, a `:root[data-theme="dark"]` block, base element styles
  (html/body/h1-h3/code/pre/table), and components: `.btn`, `.btn.ghost`,
  `.btn.danger`, `.input`, `.theme-toggle` (~36 rule blocks).
- The Workbench (`html/*.html`, `html/reviews/**`) links `/assets/index.css`
  via nginx at `static.localhost` AND via express (`localhost:1024/assets/`).
  **Its pages must keep working unchanged — they keep linking `index.css`.**
- The app's theme is driven by `workspace/app/base.js` setting
  `document.documentElement[data-theme]` — do NOT modify base.js.
- This is the ONLY phase allowed to write in `html/assets/` (two files:
  create `tokens.css`, edit `index.css`). **These live in the OUTER repo which
  is not git-tracked as part of `workspace/` — there is no commit for them;
  instead copy both files' final contents into the checkpoint dir (step 7).**

## Preconditions (FAIL if false)

1. `prompts/state/phase-1.done` exists; `workspace` git tree clean.
2. `curl -so /dev/null -w '%{http_code}' localhost:1024/assets/index.css` = 200.
3. `html/assets/tokens.css` does not exist yet.
4. Confirm current expected structure: `grep -c 'data-theme="dark"' ~/repos/tasks/html/assets/index.css` ≥ 1
   and `grep -c '\-\-sp-4' ~/repos/tasks/html/assets/index.css` ≥ 1. If the file
   diverges wildly from the description above, FAIL rather than guess.

## Work

### A. Token split

1. Create `~/repos/tasks/html/assets/tokens.css` containing ONLY: the `:root`
   token block, the `@media (prefers-color-scheme: dark)` token overrides, and
   the `:root[data-theme="dark"]` / `:root[data-theme="light"]` overrides.
   Copy them verbatim — do not rename or "improve" any variable.
2. Edit `index.css`: replace those blocks with `@import "tokens.css";` as the
   FIRST line. Everything else (base elements, `.btn`, `.input`,
   `.theme-toggle`, …) stays in `index.css` untouched. Net effect: Workbench
   pages linking `index.css` see zero change.
3. In all 13 `workspace/app/*.html`: replace the
   `<link rel="stylesheet" href="/assets/index.css" />` line with
   `<link rel="stylesheet" href="/assets/tokens.css" />`.
4. The app just lost `index.css`'s base + components (`.btn`, `.input`,
   `.theme-toggle`, h1–h3, body, code, table). Port those rules INTO
   `workspace/app/app.css` (top of file, clearly commented
   `/* ported from html/assets/index.css during Tailwind migration */`),
   verbatim, so the rendered app is pixel-identical. Check `app.css` for rules
   that previously RELIED on index.css winning or losing the cascade — the
   ported block must sit ABOVE existing app.css rules to preserve order.

### B. Theme bridge

5. Extend `workspace/app/tailwind.src.css`:
   ```css
   /* dark: variant keys off the data-theme attribute set by base.js,
      not prefers-color-scheme. */
   @custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));

   @theme {
     /* Map existing tokens into Tailwind's namespaces so utilities emit
        var() references to the SAME source of truth. */
     --color-bg: var(--bg);
     --color-bg-2: var(--bg-2);
     --color-fg: var(--fg);
     --color-fg-2: var(--fg-2);
     --color-strong: var(--strong);
     --color-em: var(--em);
     --color-accent: var(--accent);
     --color-accent-2: var(--accent-2);
     --color-on-accent: var(--on-accent);
     --color-rule: var(--rule);
     --color-warn: var(--warn);
     --color-success: var(--success);
     --radius-0: var(--r-0);
     --radius-1: var(--r-1);
     --radius-2: var(--r-2);
     --radius-3: var(--r-3);
     --radius-4: var(--r-4);
     --spacing-1: var(--sp-1);
     --spacing-2: var(--sp-2);
     --spacing-3: var(--sp-3);
     --spacing-4: var(--sp-4);
     --spacing-5: var(--sp-5);
     --spacing-6: var(--sp-6);
     --spacing-7: var(--sp-7);
     --spacing-8: var(--sp-8);
   }
   ```
   First `grep` `tokens.css` for the actual token names — if any of the vars
   above don't exist (e.g. no `--success`), omit that mapping rather than
   inventing a token. Add mappings for real tokens this list misses.
6. Rebuild: `pnpm --filter @tasks/app css:build` — exit 0.

### Verification (all must pass)

7. Copy the final `tokens.css` and `index.css` into
   `workspace/prompts/state/phase-2-assets/` (they can't be committed in the
   workspace repo; this preserves them for review/rollback).
8. `curl` 200 checks: `/assets/tokens.css`, `/assets/index.css`, `/tw.css`, `/`.
9. Playwright (headless MCP):
   - `http://localhost:1024/` renders; buttons and inputs still look styled
     (the `.btn`/`.input` port worked): take a screenshot, compare visually to
     `prompts/state/screens/phase1-dashboard.png` — layout must match.
   - Theme flip works: `browser_evaluate` →
     `document.documentElement.setAttribute('data-theme','dark')`, screenshot,
     confirm the background actually changed (evaluate
     `getComputedStyle(document.body).backgroundColor` before/after — the two
     values must differ).
   - A `dark:` utility resolves: `browser_evaluate` injecting
     `<div class="dark:bg-accent">` is NOT required — instead verify the
     built `tw.css` contains the custom variant: `grep -c 'data-theme' workspace/app/tw.css` ≥ 1.
   - Workbench unaffected: `curl -s localhost:1024/assets/index.css | head -1`
     shows the `@import "tokens.css"` line; open
     `http://static.localhost/` (or `localhost:1025/`) with playwright and
     confirm it renders with styles (fallback: skip if nginx is down, note it).
10. Screenshots into `prompts/state/screens/`: `phase2-dashboard-light.png`,
    `phase2-dashboard-dark.png`.
11. Commit the workspace changes:
    - `git add -A`
    - `git commit -m "Decouple app from index.css components; add Tailwind theme bridge (@theme + data-theme dark variant)"`

## Checkpoint

`prompts/state/phase-2.done`:

```
phase: 2
commit: <sha>
verified: tokens.css created, index.css imports it, Workbench unchanged PASS
verified: app pages link tokens.css, components ported to app.css PASS
verified: dashboard renders identical to phase-1 screenshot PASS
verified: data-theme flip changes computed background PASS
verified: tw.css contains data-theme variant PASS
verified: css:build exit 0 PASS
note: <any skipped check, e.g. nginx down>
```

On failure: `phase-2.FAILED` with details; **restore `html/assets/index.css`
from the copy you must take BEFORE editing it** (step 0 of your work: copy the
original to `prompts/state/phase-2-assets/index.css.orig` first), delete
`tokens.css`, `git checkout -- .` in workspace.
