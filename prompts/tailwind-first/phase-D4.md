# Phase D4 — Variants (`hover:`, `max-[1120px]:`) + `.hidden` reconciliation

You are executing one phase of the tailwind-first plan for the GTD web app at
`~/repos/tasks/workspace/app/`. You are **unattended**: never ask the user
anything. On anything this prompt doesn't cover, FAIL (see Fail-stop).

## Context (self-contained — assume no prior conversation)

- `workspace/` (`~/repos/tasks/workspace`) is its own git repo; commit ONLY
  there. Never touch outer `~/repos/tasks` git state.
- App at `http://localhost:1024/` via launchd — **NEVER restart it**.
- Source `app/tailwind.src.css`; build `pnpm --filter @tasks/app css:build`
  (workspace root); never hand-edit `app/app.css`.
- `@source` scans `app/*.html`, `app/views/*.js`, `app/base.js`.
- Browser: `mcp__playwright-headless__*`. Capture files land in
  `/Users/galileosanchez/repos/tasks/` — `mv` to
  `workspace/prompts/state/refactor/`. Both themes via
  `data-theme` attribute; `overflowY = "scroll"` guard.
- Write-set: `app/tailwind.src.css`, `app/app.css` (built), `app/*.html`,
  `app/views/*.js`, `app/base.js`, `prompts/state/**`.
- Verify loop per slice: baseline capture → edit → build → after capture →
  **byte-EMPTY diff** → static checks (touched-JS `node --check`; greps;
  dangling-var check; console clean, favicon-404 excepted) → one commit
  `tailwind: <desc>` + LEDGER line (`- D4x · <sha> · EMPTY · <notes>`) in
  `prompts/state/refactor/LEDGER.md`.
- Dangling-var check (must print `none`):

```bash
cd ~/repos/tasks/workspace && python3 - <<'PY'
import re
css = open("app/app.css").read()
used = set(re.findall(r'var\((--[a-zA-Z0-9-]+)', css))
defined = set(re.findall(r'(--[a-zA-Z0-9-]+)\s*:', css))
dangling = {v for v in used - defined if not v.startswith(('--tw-', '--default-'))}  # framework internals (always fallback-emitted)
print("DANGLING:", sorted(dangling) if dangling else "none")
PY
```

## Mission

Replace the remaining raw `:hover` rules and the `max-width: 1120px` `@media`
block with Tailwind variants inside the `@apply` strings, and eliminate the
custom `.hidden` utility that shadows Tailwind's. The dark-theme
`prefers-color-scheme` block is **not** in scope — it stays.

Current raw blocks (verify with grep; if a selector differs, adapt but stay
in scope):

- `.aside-nav a:hover { background: color-mix(in srgb, var(--color-accent) 12%, transparent); color: var(--color-accent); }`
- `.theme-toggle:hover { border-color: var(--color-accent); color: var(--color-accent); }`
- `.tab-btn:hover { color: var(--color-strong); }`
- `.tab:hover { color: var(--color-fg); }`
- `@media (max-width: 1120px) { … }` — collapses `.shell` to one column,
  adjusts `.aside-column` / `.main-column`.

## PRE-RUN CHECK (abort = `PRE-RUN FAIL: <reason>`; no edits)

```bash
cd ~/repos/tasks/workspace
git status --porcelain                                  # empty
test -f prompts/state/tailwind-first/phase-D3.done
grep -qE ':hover' app/tailwind.src.css                  # phase not already done
curl -sf http://localhost:1024/dashboard.html >/dev/null
pnpm --filter @tasks/app css:build
test ! -f prompts/state/tailwind-first/phase-D4.done
```

Print `PRE-RUN OK` on pass.

## WORK — three atomic slices

### D4a — Hover variants

1. Fold each `:hover` rule into its base rule's `@apply` as `hover:` utilities
   and delete the standalone rule:
   - `.tab-btn` gains `hover:text-strong`
   - `.tab` gains `hover:text-fg`
   - `.theme-toggle` gains `hover:border-accent hover:text-accent`
   - `.aside-nav a` gains
     `hover:bg-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]
     hover:text-accent` (arbitrary value is acceptable here; D5 tokenizes the
     mix)
2. **Specificity check**: `.aside-nav a.active` must still beat the hover
   background (today `a.active` [0,1,1] beats `a:hover` [0,1,1] by ORDER —
   `hover:` utilities compile inside the same `.aside-nav a` rule, so
   `a.active` still wins by specificity [0,1,1] > … verify EMPIRICALLY, step
   4).
3. Gate — hover states can't be captured by the standard snapshot; verify in
   three parts:
   a. Static gate: standard before/after capture of the four elements'
      NON-hover computed styles (must be byte-EMPTY).
   b. Built-css equivalence: extract each compiled hover rule from `app.css`
      before and after; the after-form must declare the same properties with
      the same values (selector shape may change from `.tab-btn:hover` to
      `.tab-btn:hover,.tab-btn:where(...)` etc. — the DECLARATIONS must
      match).
   c. Empirical: `browser_snapshot` to obtain element refs, then
      `browser_hover` each of the four elements and read its computed
      color/background/border-color via `browser_evaluate`
      (`document.querySelector(sel).matches(":hover")` should be true while
      hovered); compare against the original rule's expected values (accent =
      `#268bd2` light / `#e16994` dark; strong = `#002b36`/`#ffffff`; fg =
      `#073642`/`#eee8d5`). Also hover an `.aside-nav a.active` and confirm
      its background stays the solid accent (not the 12% mix).
4. Commit + ledger.

### D4b — Responsive variant

1. Move every declaration in the `@media (max-width: 1120px)` block into its
   owner rule's `@apply` as `max-[1120px]:` utilities (e.g. `.shell` gains
   `max-[1120px]:grid-cols-[minmax(0,1fr)]` — translate each decl to the
   matching utility; where a named utility would alter the computed string use
   the arbitrary/property form `max-[1120px]:[prop:value]`). Delete the block.
2. Gate at BOTH widths: capture `.shell`, `.aside-column`, `.main-column`
   (display, gridTemplateColumns, position, order, padding, minHeight,
   borderRightWidth) at 1280px AND 1100px (`browser_resize`), both themes,
   before/after — byte-EMPTY.
3. Commit + ledger.

### D4c — `.hidden` reconciliation

1. Audit first: `grep -rn "hidden" app/*.html app/views/*.js app/base.js |
   grep -vE 'js-|\[hidden\]|removeAttribute|setAttribute'` and specifically
   `classList.(add|remove|toggle)\(['"]hidden` — find every consumer of the
   CLASS `hidden` (vs the ATTRIBUTE `hidden`, which is separate and stays).
2. Tailwind's `hidden` utility is `display: none` (no `!important`); ours is
   `display: none !important`. Determine whether any current consumer relies
   on `!important` (i.e. the element also carries a display-setting utility
   or rule like `flex`/`grid`/`.toolbar`). For each such case, switching to
   Tailwind's `hidden` could LOSE (utilities layer, source order). Resolution
   rules, in order of preference: (a) if no consumer needs `!important`,
   delete our `.hidden` rule — Tailwind's utility takes over identically;
   (b) if a consumer needs it, convert that consumer to the `hidden`
   ATTRIBUTE + the existing `[hidden]` handling instead, then delete the
   rule. Do not keep the custom rule.
3. Gate: for every consumer element found in (1), capture its computed
   `display` in both the hidden and revealed state (toggle via the same JS
   path the app uses — e.g. `classList.add/remove("hidden")`), before/after.
   All must match. Also run the full-app smoke (all 13 pages load, console
   clean) since display toggling is app-wide behavior.
4. `node --check` touched JS. Commit + ledger.

## POST-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git status --porcelain                                       # empty
grep -cE ':hover' app/tailwind.src.css                       # 0
grep -c '@media (max-width' app/tailwind.src.css             # 0
grep -c '@media (prefers-color-scheme' app/tailwind.src.css  # 1 (dark block KEPT)
grep -n '\.hidden {' app/tailwind.src.css && echo FAIL || echo ok
# dangling-var check → none
# git log: 3 new commits; LEDGER has D4a-c lines
```

Smoke: dashboard at 1280 + 1100 both themes; hover-verify one element; toggle
one hidden consumer. Write `prompts/state/tailwind-first/phase-D4.done`
(SHAs, post-check output, hover-verification values, `RESULT: PASS`), commit
it (`tailwind-first: phase D4 checkpoint`), report
`PHASE D4 RESULT: PASS — …`.

## Fail-stop

Any failure: `git checkout -- .` (failing slice only), write
`prompts/state/tailwind-first/phase-D4.FAILED` (slice, evidence), report
`PHASE D4 RESULT: FAIL — <reason>`. No `.done`, no further slices.
