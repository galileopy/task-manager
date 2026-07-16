# Phase D3 — Type scale + token-valued arbitraries

You are executing one phase of the tailwind-first plan for the GTD web app at
`~/repos/tasks/workspace/app/`. You are **unattended**: never ask the user
anything. If you hit a situation this prompt doesn't cover, FAIL (see
Fail-stop) — do not improvise beyond scope.

## Context (self-contained — assume no prior conversation)

- `workspace/` (`~/repos/tasks/workspace`) is its own git repo. Commit ONLY
  there; never touch the outer `~/repos/tasks` git state.
- App served by launchd at `http://localhost:1024/` — **NEVER restart it**.
- CSS source `app/tailwind.src.css` (Tailwind v4); built `app/app.css` via
  `pnpm --filter @tasks/app css:build` (workspace root). Never hand-edit
  app.css.
- Markup scanned by `@source`: `app/*.html`, `app/views/*.js`, `app/base.js` —
  utilities in JS template strings work.
- Browser: `mcp__playwright-headless__*`; `browser_evaluate` `filename` output
  lands in `/Users/galileosanchez/repos/tasks/` (outer root) — `mv` into
  `workspace/prompts/state/refactor/`. Both themes via
  `document.documentElement.setAttribute("data-theme", light|dark)`. Guard
  `documentElement.style.overflowY = "scroll"` before measuring.
- Write-set: `app/tailwind.src.css`, `app/app.css` (built), `app/*.html`,
  `app/views/*.js`, `app/base.js`, `prompts/state/**`.
- Prior lessons: `@theme` tokens are tree-shaken unless referenced by a named
  utility (arbitrary `var()` refs don't count); token deletions/renames need a
  FULL-tree grep + built-css dangling-var check; a raw decl after `@apply`
  overrides it.

## Mission

Give the app a real type scale in `@theme` and adopt it, then fix arbitrary
values that duplicate existing spacing/radius tokens. Byte-identical computed
styles throughout.

**Type-token naming (fixed — do not invent different names):**

| Token | Value | Replaces |
|---|---|---|
| `--text-tiny` | 10px | `text-[10px]` |
| `--text-label` | 11px | `text-[11px]` |
| `--text-caption` | 12px | `text-[12px]` |
| `--text-ui` | 13px | `text-[13px]` |
| `--text-note` | 14px | `text-[14px]` |
| `--text-body` | 15px | `text-[15px]` (if any) |
| `--text-h3` | 16px | `text-[16px]` |
| `--text-h2` | 20px | `text-[20px]` |
| `--text-title` | 24px | `text-[24px]` |
| `--text-h1` | 28px | (base-layer h1, only if it uses an arbitrary/raw size you touch — the raw `font-size: 28px` decl in `@layer base h1` may simply stay) |
| `--tracking-label` | 0.08em | `tracking-[0.08em]` |
| `--leading-label` | 1.4 | `leading-[1.4]` |
| `--leading-heading` | 1.2 | `leading-[1.2]` |

**CRITICAL — define sizes WITHOUT `--text-*--line-height` pairs.** Today's
`text-[13px]` emits `font-size` only (line-height inherits). A token with a
line-height pair would emit both and change computed lineHeight → gate
failure. Plain size tokens preserve behavior exactly. (`--tracking-*` /
`--leading-*` are separate namespaces feeding `tracking-label` /
`leading-label` utilities — also single-property, safe.)

Keep 13.5px (`table` base rule) raw if it exists as a raw decl — no token for
a one-off fraction. Leave genuinely non-token arbitraries alone:
`py-[2px]`, `px-[5px]`, `min-w-[16px]`, `max-h-[360px]`, `w-[min(…)]`,
`z-[9]`, `z-[100]`, `grid-cols-[…]`, `bg-[color-mix(…)]` (D5's job),
`border-l-[3px]`, `top-px`, `-mb-px`.

## PRE-RUN CHECK (abort = print `PRE-RUN FAIL: <reason>`; no edits)

```bash
cd ~/repos/tasks/workspace
git status --porcelain                                    # empty
test -f prompts/state/tailwind-first/phase-D2.done        # D2 complete
grep -rEn 'var\(--(sp|r)-[0-9]|rounded-\[var' app/ | grep -v prompts && exit 1 || true   # D2 exit criteria hold
grep -qE 'text-\[13px\]' app/tailwind.src.css             # phase not already done
curl -sf http://localhost:1024/dashboard.html >/dev/null
pnpm --filter @tasks/app css:build
test ! -f prompts/state/tailwind-first/phase-D3.done
```

On pass print `PRE-RUN OK`.

## WORK — three atomic slices

Use the same verify loop as every phase: baseline capture (both themes,
scroll guard) → edit → build → after capture → **byte-EMPTY diff** → static
checks (`node --check` touched JS; slice greps; dangling-var check → `none`;
console clean, favicon 404 excepted) → one commit `tailwind: <desc>` +
LEDGER line (`- D3x · <sha> · EMPTY · <notes>`).

Dangling-var check:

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

### D3a — Define the scale + adopt in `tailwind.src.css`

1. Add the `--text-*`, `--tracking-*`, `--leading-*` tokens to `@theme`
   (values above, NO line-height pairs).
2. In `tailwind.src.css` only, replace `text-[NNpx]` → the named token utility
   per the table; `tracking-[0.08em]` → `tracking-label`;
   `leading-[1.4]` → `leading-label`; `leading-[1.2]` → `leading-heading`;
   `leading-[1.3]` → leave as-is unless you define `--leading-snug-ish`? NO —
   leave `leading-[1.3]` raw (single use, no token mandated).
3. Gate on: dashboard (btn, input, tab-btn + .count, pill, aside-nav-title,
   aside-nav a, theme-toggle, palette-empty), inbox (comment header, injected
   `.label`), settings (field label). Measure `fontSize`, `lineHeight`,
   `letterSpacing`, `fontWeight`, `color`.

### D3b — Adopt across markup

1. `grep -rn 'text-\[' app/*.html app/views/*.js app/base.js` — replace every
   token-valued size per the table (`text-[11px]`→`text-label`, `[24px]`→
   `text-title`, `[20px]`→`text-h2`, `[16px]`→`text-h3`, `[12px]`→
   `text-caption`, `[10px]`→`text-tiny`, `[13px]`→`text-ui`, `[14px]`→
   `text-note`). Same for `tracking-[0.08em]`→`tracking-label` and
   `leading-[1.4]`→`leading-label`, `leading-[1.2]`→`leading-heading`.
2. The eyebrow trio (`text-[11px] tracking-[0.08em] leading-[1.4]`, ~21 sites)
   becomes `text-label tracking-label leading-label` — do a scripted replace
   (python, exact-string) across the tree, then grep to confirm zero misses.
3. `node --check` every touched `.js`.
4. Gate on the pages with the heaviest markup usage: capture ALL `<p>` and
   `<span>` elements' `fontSize/lineHeight/letterSpacing` in document order on
   inbox, capture (page), someday, dashboard (matches the Phase-A selector
   strategy — class names in markup are changing, element order is stable).

### D3c — Token-valued spatial arbitraries

1. In `tailwind.src.css`: `py-[6px]`→`py-2`, `px-[12px]`→`px-4`
   (theme-toggle), `top-[20px] right-[20px]`→`top-6 right-6` (theme-toggle;
   20px = spacing-6), `rounded-[999px]`→`rounded-full` (tab-btn .count;
   computed borderRadius differs textually: `999px` vs
   `3.35544e+07px`/`calc(infinity*1px)` — CHECK the computed string in the
   baseline first; if the computed borderRadius string changes but renders
   identically (fully-rounded either way, element is 16-20px tall), record the
   before/after strings in the ledger note and allow THIS SINGLE property to
   differ — every other property must still be byte-identical. If unsure,
   keep `rounded-[999px]`.)
2. Markup: `grep -rn 'py-\[6px\]\|px-\[12px\]\|top-\[20px\]\|right-\[20px\]'
   app/*.html app/views/*.js app/base.js` — same replacements if any hits.
3. Gate on dashboard (theme-toggle position/padding, tab-btn .count radius),
   measuring `top,right,padding,borderRadius`.

## POST-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git status --porcelain                                   # empty
grep -rEn 'text-\[1[0-6]px\]|text-\[2[048]px\]' app/ --include='*.html' --include='*.js' --include='*.css' | grep -v app.css && echo FAIL || echo ok
grep -rEn 'tracking-\[0\.08em\]|leading-\[1\.4\]' app/ --include='*.html' --include='*.js' --include='*.css' | grep -v app.css && echo FAIL || echo ok
grep -rEn 'py-\[6px\]|px-\[12px\]|top-\[20px\]|right-\[20px\]' app/ && echo FAIL || echo ok
# dangling-var check → none
# built app.css defines every --text-*/--tracking-label/--leading-* actually used
# git log: 3 new commits; LEDGER has D3a-c lines
```

Smoke: dashboard + inbox + capture, both themes, body bg
rgb(253,246,227)/rgb(47,76,118), console clean. Write
`prompts/state/tailwind-first/phase-D3.done` (commit SHAs + post-check output
+ `RESULT: PASS`), commit it (`tailwind-first: phase D3 checkpoint`), report
`PHASE D3 RESULT: PASS — …`.

## Fail-stop

Any gate failure / uncovered situation: `git checkout -- .` (failing slice
only), write `prompts/state/tailwind-first/phase-D3.FAILED` (slice, diff,
observations), report `PHASE D3 RESULT: FAIL — <reason>`. No `.done` file, no
further slices.
