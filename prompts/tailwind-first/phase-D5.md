# Phase D5 — Inline single-surface classes + tokenize repeated color-mixes

You are executing the final phase of the tailwind-first plan for the GTD web
app at `~/repos/tasks/workspace/app/`. **Unattended**: never ask the user
anything. On anything this prompt doesn't cover, FAIL (see Fail-stop).

## Context (self-contained — assume no prior conversation)

- `workspace/` (`~/repos/tasks/workspace`) is its own git repo; commit ONLY
  there. Never touch outer `~/repos/tasks` git state.
- App at `http://localhost:1024/` via launchd — **NEVER restart it**.
- Source `app/tailwind.src.css`; build `pnpm --filter @tasks/app css:build`
  (workspace root); never hand-edit `app/app.css`.
- `@source` scans `app/*.html`, `app/views/*.js`, `app/base.js` — utility
  strings in JS templates work.
- Browser: `mcp__playwright-headless__*`. Capture files land in
  `/Users/galileosanchez/repos/tasks/` — `mv` to
  `workspace/prompts/state/refactor/`. Both themes via `data-theme`
  attribute; `overflowY = "scroll"` guard before measuring.
- Write-set: `app/tailwind.src.css`, `app/app.css` (built), `app/*.html`,
  `app/views/*.js`, `app/base.js`, `prompts/state/**`.
- Verify loop per slice: baseline capture → edit → build → after capture →
  **byte-EMPTY diff** → static checks (`node --check` touched JS; greps;
  dangling-var check → `none`; console clean, favicon-404 excepted) → one
  commit `tailwind: <desc>` + LEDGER line (`- D5x · <sha> · EMPTY · <notes>`)
  in `prompts/state/refactor/LEDGER.md`.
- Tree-shaking lesson: `@theme` tokens emit only when a NAMED utility uses
  them; after tokenizing, confirm the token is defined in built `app.css`.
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

1. Inline the five **single-surface** component classes into their one home
   and delete their rules: `ctl` (dashboard views JS), `modal-card` (inbox
   HTML), `aside-nav` family (HTML aside / base.js nav builder — discover),
   `tab-btn` family (dashboard views JS), `theme-toggle` (base.js injector).
2. Tokenize the three repeated color-mix expressions as `@theme` color tokens
   and adopt them everywhere (CSS + markup).

**What must NOT be inlined** (shared/contract classes — keep as `@apply`
rules): `btn`, `input`, `list`, `stack`, `stack-tight`, `banner`, `pill`,
`callout`, `comment`, `panel`, `task-meta`, `task-notes`, `field`,
`form-grid`, `toolbar`, `page-header`, `page-header-actions`, `tab`/`tab-row`
(2 files), `modal-backdrop`, `command-palette`, `palette-*`, `shell`,
`main-column`, `aside-column`, `hidden`-attribute handling, all `js-*` hooks.

**Color-mix tokens (fixed names):**

| Token | Value (light — dark derives via the referenced vars) | Replaces |
|---|---|---|
| `--color-bg-soft` | `color-mix(in srgb, var(--color-bg-2) 60%, var(--color-bg))` | `bg-[color-mix(in_srgb,var(--color-bg-2)_60%,var(--color-bg))]` (~9 markup sites: empty-states) |
| `--color-accent-soft` | `color-mix(in srgb, var(--color-accent) 12%, transparent)` | aside-nav hover mix (now a `hover:bg-[…]` arbitrary from D4) |
| `--color-accent-wash` | `color-mix(in srgb, var(--color-accent) 12%, var(--color-bg))` | `.palette-item.active` background |
| `--color-accent-2-soft` | `color-mix(in srgb, var(--color-accent-2) 8%, transparent)` | `.comment .body blockquote` background |

Because these are defined IN TERMS OF the theme-varying `--color-*` vars,
they need no dark overrides — but `@theme` inlines values at build?? NO:
`@theme` emits `--color-bg-soft: color-mix(...)` on `:root` and the inner
`var()`s resolve at runtime per theme. Verify empirically in dark.

## PRE-RUN CHECK (abort = `PRE-RUN FAIL: <reason>`; no edits)

```bash
cd ~/repos/tasks/workspace
git status --porcelain                                   # empty
test -f prompts/state/tailwind-first/phase-D4.done
grep -q '\.modal-card {' app/tailwind.src.css            # phase not already done
curl -sf http://localhost:1024/dashboard.html >/dev/null
pnpm --filter @tasks/app css:build
test ! -f prompts/state/tailwind-first/phase-D5.done
```

Print `PRE-RUN OK` on pass.

## WORK — atomic slices (one commit each)

### D5a–D5e — Inline one class family per slice

For EACH of `ctl`, `modal-card`, `aside-nav` (title/ul/li/a/a.active as one
family), `tab-btn` (+`.active`, `.count`, `.active .count`), `theme-toggle`:

1. **Locate the single surface**: grep the tree for the class; confirm exactly
   one HTML file or one JS template builds it. If it unexpectedly appears in
   >1 file, SKIP that family (note in ledger `SKIPPED: multi-surface`) —
   don't force it.
2. **Move the utilities**: append the rule's `@apply` string (and any variant
   utilities added in D4) onto the element's `class="…"` in that surface,
   KEEPING the original class name in place if any JS toggles state by it
   (e.g. `tab-btn active` — JS reads/toggles `active`; then the state rule
   `.tab-btn.active { … }` must survive as a rule, so ONLY inline the
   stateless parts and keep the state rules — if that split gets messy for a
   family, SKIP it with a ledger note instead of half-doing it).
   Where the rule body had raw decls that have no clean utility
   (`font: inherit`, `border: none`, `border-bottom: 2px solid transparent`),
   the family is NOT cleanly inlinable → SKIP with ledger note. Expected
   clean candidates: `modal-card` (pure `@apply` + one raw border-bottom on
   header — header can keep a small rule or use
   `[border-bottom:1px_solid_var(--color-rule)]`), `ctl`. Judge each by its
   actual body.
3. Delete the rule(s) you fully inlined.
4. Gate: standard before/after computed capture of the family's elements on
   its page (modal via un-hiding `.modal-backdrop.js-modal`; palette via
   Cmd+.; nav-active/hover states as in D4). `node --check` touched JS.
5. Commit + ledger (state exactly what was inlined vs skipped and why).

An honest outcome here may be "2 inlined, 3 skipped" — correctness beats
completeness. Skips are reported, not silent.

### D5f — Color-mix tokens

1. Add the four tokens to `@theme` (exact expressions above).
2. Adopt: markup `bg-[color-mix(in_srgb,var(--color-bg-2)_60%,var(--color-bg))]`
   → `bg-bg-soft` (scripted exact-string replace across
   `app/*.html app/views/*.js`); CSS `.palette-item.active` raw background →
   `@apply bg-accent-wash`; blockquote mix → `@apply bg-accent-2-soft`;
   D4's `hover:bg-[color-mix…]` on `.aside-nav a` (or its inlined location) →
   `hover:bg-accent-soft`.
3. Confirm each token is EMITTED in built app.css (named-utility usage forces
   it) and dangling-var check `none`.
4. Gate: empty-state background on tickler/ready (un-hide `.js-empty`;
   expected light `color(srgb 0.9569 0.9318 0.8573)` ≈ rgb(244,238,219), dark
   ≈ rgb(54,84,129)); palette-item.active; blockquote (inject into
   `.comment .body` on inbox); aside-nav hover empirically. Both themes.
5. Commit + ledger.

## POST-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git status --porcelain                            # empty
# every family either inlined (rule gone) or ledger-noted SKIPPED:
for c in '\.ctl {' '\.modal-card {' '\.aside-nav a {' '\.tab-btn {' '\.theme-toggle {'; do
  grep -q "$c" app/tailwind.src.css && grep -q 'SKIPPED' prompts/state/refactor/LEDGER.md || true
done
grep -rn 'color-mix' app/*.html app/views/*.js && echo FAIL || echo ok   # markup clean
grep -c 'color-mix' app/tailwind.src.css          # only the 4 @theme token lines
# dangling-var check → none
# git log: 1 commit per executed slice; LEDGER has D5a..D5f lines
```

Full-app smoke: all 13 pages (capture, dashboard, inbox, index, project,
projects, ready, settings, someday, tickler, today, waiting, weekly-review)
load with body bg rgb(253,246,227) light / rgb(47,76,118) dark and zero
console errors (favicon 404 excepted). Then update
`prompts/state/refactor/REFACTOR-COMPLETE.md`: append a "Tailwind-first
completion (D2–D5)" section with final `wc -l app/tailwind.src.css`, the
per-phase commit lists, what was skipped and why. Write
`prompts/state/tailwind-first/phase-D5.done` (SHAs, post-check output,
skip-list, `RESULT: PASS`), commit (`tailwind-first: phase D5 checkpoint +
completion report`), report `PHASE D5 RESULT: PASS — …`.

## Fail-stop

Any failure: `git checkout -- .` (failing slice only), write
`prompts/state/tailwind-first/phase-D5.FAILED` (slice, evidence), report
`PHASE D5 RESULT: FAIL — <reason>`. No `.done`, no further slices.
