# Phase D2 — Token collapse: radius, spacing, shadow, font into `@theme`

You are executing one phase of the tailwind-first plan for the GTD web app at
`~/repos/tasks/workspace/app/`. You are **unattended**: never ask the user
anything. If you hit a situation this prompt doesn't cover, FAIL (see
Fail-stop) — do not improvise beyond scope.

## Context (self-contained — assume no prior conversation)

- `workspace/` (`~/repos/tasks/workspace`) is its own git repo. Commit ONLY
  there. Never touch the outer `~/repos/tasks` git state.
- The app is served by a launchd service at `http://localhost:1024/`.
  **NEVER restart or reconfigure it.** Static/CSS changes are picked up on
  page reload.
- CSS source: `app/tailwind.src.css` (Tailwind v4 CSS-first). Built artifact:
  `app/app.css` — NEVER hand-edit; rebuild with
  `pnpm --filter @tasks/app css:build` from the workspace root.
- Markup: `app/*.html` (13 pages), `app/views/*.js`, `app/base.js` — all
  scanned by `@source`, so utility classes in JS template strings work.
- Browser automation: `mcp__playwright-headless__*` tools. `browser_evaluate`
  with a `filename` writes the result file to the OUTER repo root
  `/Users/galileosanchez/repos/tasks/` — `mv` captures into
  `workspace/prompts/state/refactor/`.
- Themes: light default; dark via `data-theme="dark"` on `<html>` (and a
  `prefers-color-scheme` block). Measure BOTH themes by setting
  `document.documentElement.setAttribute("data-theme", theme)` explicitly.
- Write-set: `app/tailwind.src.css`, `app/app.css` (built), `app/*.html`,
  `app/views/*.js`, `app/base.js`, `prompts/state/**`. Nothing else.

**Token values (current `:root` in tailwind.src.css):**
spacing `--sp-1..8` = 4, 6, 8, 12, 16, 20, 24, 32 px ·
radius `--r-0..4` = 3, 4, 6, 8, 10 px ·
`--shadow-md: 0 4px 14px rgba(7,54,66,0.12)` / `--shadow-lg: 0 6px 20px rgba(7,54,66,0.18)`
(dark override in BOTH dark blocks: `0 4px 14px rgba(0,0,0,0.4)` / `0 6px 20px rgba(0,0,0,0.5)`) ·
`--font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif` ·
`--font-mono: "SF Mono", Menlo, Consolas, ui-monospace, monospace` (no dark variance).

**Critical prior lessons:**
- *Tree-shaking (D1e):* `@theme` tokens are emitted ONLY if a named utility (or
  emitted decl) references them. An arbitrary `rounded-[var(--radius-2)]` does
  NOT force emission → the var would be undefined at runtime. That is WHY this
  phase converts to **named** `rounded-N` utilities.
- *Dangling refs (D1f):* markup arbitrary values can reference tokens too.
  After ANY token deletion, grep the FULL tree (`app/*.html app/views/*.js
  app/base.js app/tailwind.src.css`) and run the dangling-var check (below).
- *`@apply` order matters:* a raw decl after `@apply` overrides it (`font:
  inherit` must precede a font-size utility).
- Computed-string preservation: named `rounded-1` emits
  `border-radius: var(--radius-1)` → computes to `4px`, identical to today's
  `rounded-[var(--r-1)]`.
- **SHADOW EXCEPTION (learned from the first D2 run — do NOT convert shadows):**
  a first attempt at this phase converted the box-shadow consumers to
  `@apply shadow-md`/`shadow-lg`. It FAILED, for two independent reasons, and
  neither has a workaround in this Tailwind version:
  1. Tailwind v4 does NOT emit `box-shadow: var(--shadow-md)` for a named
     shadow utility. It emits a decomposed multi-layer composite
     (`--tw-shadow: 0 4px 14px var(--tw-shadow-color, #0736421f); box-shadow:
     var(--tw-inset-shadow), …, var(--tw-shadow);`) with the LIGHT value baked
     in at build time. That is a non-empty computed-style diff even in light
     mode (single layer → 5 layers), and it hard-codes the light color so the
     runtime dark override (which redefines `--shadow-md`) never applies —
     dark-mode shadows regress to the light color.
  2. Moving `--shadow-md/lg` into `@theme` while keeping raw
     `box-shadow: var(--shadow-md)` refs would tree-shake the light default
     away (D1e), breaking light mode.
  A runtime-themed, single-layer, byte-exact shadow can't be a Tailwind
  `@theme` named utility here. Therefore shadows STAY as plain `:root` custom
  properties with raw `var(--shadow-*)` consumers — untouched. D2c migrates
  only the fonts.

## PRE-RUN CHECK (abort = print `PRE-RUN FAIL: <reason>` and stop; no edits)

```bash
cd ~/repos/tasks/workspace
git status --porcelain            # must be empty
grep -q '^- D1f' prompts/state/refactor/LEDGER.md   # predecessor complete
curl -sf http://localhost:1024/dashboard.html >/dev/null      # server up
pnpm --filter @tasks/app css:build                             # builds clean as-is
test ! -f prompts/state/tailwind-first/phase-D2.done           # not already claimed
```

All must pass. On pass print `PRE-RUN OK` and continue.

### RESUME AWARENESS (this phase is being re-run after a partial completion)

D2a (radius) and D2b (spacing) were completed and committed in a prior run and
**stand** — do NOT redo them. Only **D2c (font)** remains, and it was
re-scoped to exclude shadows (see SHADOW EXCEPTION above). Before each slice,
check whether it is already applied and SKIP if so:

```bash
cd ~/repos/tasks/workspace
grep -q -- '--radius-0: 3px' app/tailwind.src.css   && echo "D2a already done — SKIP"
grep -q -- '--spacing-1: 4px' app/tailwind.src.css  && echo "D2b already done — SKIP"
grep -qE 'font-family: var\(--font-sans\)' app/tailwind.src.css && echo "D2c NOT done — RUN it"
```

Run only the slice(s) not yet applied — in practice that is D2c alone. The
final commit count for this phase is still 3 (D2a + D2b + D2c); D2a and D2b are
the pre-existing commits, D2c is the one you add now.

## WORK — three atomic slices, each with the full verify loop

### The verify loop (every slice)

1. **Baseline**: with the current built `app.css`, capture computed styles for
   the slice's selector set on its pages, both themes, as JSON via
   `browser_evaluate` (+`filename`). Guard `document.documentElement.style.
   overflowY = "scroll"` first (kills scrollbar-width noise). `mv` the file
   from the outer repo root into `prompts/state/refactor/`.
2. Edit source files.
3. `pnpm --filter @tasks/app css:build` — must exit 0.
4. Capture **after** with the byte-identical snippet.
5. `diff` before/after must be **EMPTY**. Non-empty → Fail-stop.
6. Static checks: `node --check` any touched `.js`; grep checks for the slice;
   dangling-var check (below) prints `none`; console error-free
   (`browser_console_messages` onlyErrors — ignore the known
   `favicon.ico 404`).
7. One commit `tailwind: <slice description>` + append a line to
   `prompts/state/refactor/LEDGER.md`
   (format: `- D2x · <shortsha> · EMPTY · <pages/selectors/notes>`).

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

### D2a — Radius

1. In `@theme`: `--radius-0: 3px; --radius-1: 4px; --radius-2: 6px;
   --radius-3: 8px; --radius-4: 10px;` (replace the `var(--r-N)` lines).
2. Delete `--r-0..4` from `:root`.
3. Replace every `rounded-[var(--r-N)]` with named `rounded-N` — they exist in
   BOTH `tailwind.src.css` `@apply` lines AND markup
   (`grep -rl 'rounded-\[var' app/` first; expect src + several html/js files).
4. Composites: `.callout` `rounded-[0_var(--r-1)_var(--r-1)_0]` →
   `rounded-r-1` (top-left/bottom-left stay 0 — verify computed
   `borderRadius === "0px 4px 4px 0px"`). `.tab`'s raw
   `border-radius: var(--r-1) var(--r-1) 0 0` → `@apply rounded-t-1`
   (computed `"4px 4px 0px 0px"`).
5. Base layer: `code { border-radius: var(--r-0) }` → `@apply rounded-0;`
   `pre { border-radius: var(--r-1) }` → `@apply rounded-1;` (keep the other
   decls of those rules untouched).
6. Verify in built `app.css` that each `--radius-N` you use is defined
   (grep), plus the loop's gates. Capture set: dashboard (toolbar, btn, input,
   pill, palette-panel, palette-item, theme-toggle, aside-nav a, tab-btn),
   inbox (comment, modal-card, callout if present — else someday for callout;
   inject `<code>x</code>` and `<pre>y</pre>` into `.comment .body` for the
   base radii, remove after), weekly-review (.tab / .tab.active). Measure at
   minimum `borderRadius` (full string), `backgroundColor`, `borderColor`.

### D2b — Spacing

1. In `@theme`: `--spacing-1: 4px; … --spacing-8: 32px;` (replace the
   `var(--sp-N)` lines).
2. Delete `--sp-1..8` from `:root`.
3. Rewrite the remaining raw `var(--sp-N)` consumers
   (`grep -n 'var(--sp-' app/tailwind.src.css` — expect ~8: table margin,
   th/td padding, a `gap`, `margin-top`s, `padding` in `.pill`-adjacent rules,
   and two `padding-left/right` inside the kept `@media` block). Prefer
   `@apply` named utilities where the rule is clean (e.g.
   `padding: var(--sp-2) var(--sp-3)` → `@apply py-2 px-3`;
   `margin: var(--sp-3) 0 var(--sp-4)` → `@apply mt-3 mb-4 mx-0`). Inside the
   `@media` block (which D4 will convert later) use `var(--spacing-N)` raw —
   emission is already forced by the ubiquitous named spacing utilities.
4. Also grep markup for `var(--sp-` (D1f lesson) — rewrite any hits.
5. Gates. Capture set: whichever page renders a `<table>` (check
   weekly-review, dashboard; if none renders one, inject a probe
   `<table><tr><th>h</th><td>d</td></tr></table>` into a `.body`, measure,
   remove) + dashboard at BOTH 1280px and 1100px widths (the `@media` block's
   `padding-left/right` rewrite — resize via `browser_resize`). Measure
   `margin`, `padding`, `gap`.

### D2c — Font (shadows deliberately excluded — see SHADOW EXCEPTION above)

**Do NOT touch `--shadow-md/--shadow-lg` or their `box-shadow: var(--shadow-*)`
consumers.** They stay as-is in `:root` (runtime-themed, byte-exact). This
slice migrates only the fonts.

1. Move `--font-sans/--font-mono` into `@theme` (delete them from `:root`).
   Replace `font-family: var(--font-sans)` → `@apply font-sans;` (body rule)
   and `font-family: var(--font-mono)` → `@apply font-mono;` (`code, pre`
   grouped rule and `.theme-toggle`). NOTE: `.tab`/`.tab-btn` use
   `font: inherit` (shorthand) — leave those exactly as-is, ordering intact.
2. After this slice `:root { }` still holds the two `--shadow-md/--shadow-lg`
   tokens plus the scrim comment — **keep the `:root` block; do NOT delete it.**
   Only the font tokens leave it.
3. Gates. Capture set: dashboard (toolbar boxShadow, palette-panel via Cmd+.
   `browser_press_key` "Meta+.", theme-toggle fontFamily), inbox (modal-card:
   un-hide via `document.querySelector(".modal-backdrop.js-modal")
   .removeAttribute("hidden")`; inject `<code>` for fontFamily), body
   fontFamily. Measure `boxShadow` + `fontFamily` (full strings) both themes.
   fontFamily is what this slice changes; boxShadow MUST come back
   byte-identical (you didn't touch it) — if it doesn't, something else broke,
   Fail-stop.

## POST-RUN CHECK (all must pass before reporting done)

```bash
cd ~/repos/tasks/workspace
git status --porcelain                                   # empty (all committed)
grep -rEn 'var\(--(sp|r)-[0-9]' app/ && echo FAIL || echo ok   # no legacy refs
grep -rEn 'rounded-\[var' app/ && echo FAIL || echo ok         # no arbitrary radius
grep -En 'var\(--font-' app/tailwind.src.css && echo FAIL || echo ok
                                                         # font refs gone; shadow
                                                         # refs (var(--shadow-*))
                                                         # INTENTIONALLY REMAIN
                                                         # (SHADOW EXCEPTION)
grep -c ':root {' app/tailwind.src.css                   # 1 — the :root block stays
                                                         # (holds --shadow-md/lg +
                                                         # scrim comment). The
                                                         # dark-override blocks
                                                         # (:root[data-theme] and
                                                         # media :root:not(...)) also
                                                         # remain, uncounted by this
                                                         # grep.
# dangling-var check → none
# git log shows 3 new commits "tailwind: ..." since pre-run
# LEDGER.md has D2a, D2b, D2c lines
```

Then a final smoke: navigate dashboard + inbox, both themes, confirm body
background = rgb(253,246,227) light / rgb(47,76,118) dark, zero console
errors (favicon 404 excepted). On success write
`prompts/state/tailwind-first/phase-D2.done` containing the three commit SHAs,
the post-check outputs, and `RESULT: PASS`, commit it
(`tailwind-first: phase D2 checkpoint`), and report:
`PHASE D2 RESULT: PASS — <3 SHAs>, gates EMPTY, post-checks clean`.

## Fail-stop

On any gate failure or uncovered situation: `git checkout -- .` (discard the
failing slice only — committed slices stay), write
`prompts/state/tailwind-first/phase-D2.FAILED` with the failing slice, the
diff output, and what you observed. Report `PHASE D2 RESULT: FAIL — <reason>`.
Do NOT write the `.done` file. Do NOT continue to the next slice.
