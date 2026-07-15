# Plan — stricter, cleaner Tailwind refactor of `@tasks/app`

Follow-up to the Tailwind migration (phases 0–5) and the token-internalization +
base-layer dedup that followed it. The migration deliberately stopped at a
"strangler" state: markup uses utilities, but ~100 hand-written rules remain in
`app/tailwind.src.css` (a `@layer base` block, a token block, and ~40 named
component classes). This plan takes that to a stricter end state.

## Goal

Minimize hand-written CSS. Every rule that survives must earn its place under a
written rule. Nothing regresses visually — each unit is proven with a
computed-style equivalence check (see Verification), not eyeballing.

## Definition of "clean" (the target)

1. **Utilities in markup by default.** Presentational, static styling lives as
   Tailwind utility classes in the `.html` / `views/*.js` markup.
2. **Component classes only when justified**, by one of:
   - **Stateful / JS-toggled** — a `.active`/variant class flipped by JS
     (`pill`, `tab`, `tab-btn`, `aside-nav a.active`, `palette-item.active`,
     `banner.success|warn`, `btn.ghost|danger`, `input:focus`/`::placeholder`).
   - **JS-injected** — built by `base.js`/`commands.js`, never written as a
     literal `class="…"` in markup (`theme-toggle`, `command-palette`,
     `palette-item`, `modal-backdrop`). These MUST stay classes.
   - **Complex reused composite** — a multi-element structure with child
     selectors used in ≥3 places (`shell`+`aside-column`+`main-column`,
     `comment`/`panel` with `header`/`.body`/`.who`, `modal-card`, `toolbar`).
3. **Retained component classes are defined with `@apply`**, not raw
   `property: var(--token)` CSS — so the source is Tailwind utilities all the
   way down and there is no second styling vocabulary.
4. **No dead rules.** Any class with zero references (and not JS-injected) is
   deleted.
5. **One token layer.** Today `@theme` aliases `--color-bg: var(--bg)` etc.,
   so there are two names for every token. Collapse to one (stretch goal —
   highest blast radius, do last and only if time allows).

## Strategy decision (chosen, with the rejected alternative)

**Chosen: `@apply` component layer + inline utilities for one-offs.** Retained
classes keep their names but are rewritten with `@apply`; genuinely single-use
blocks are inlined as utilities.

**Rejected: inline-everything (pure utility soup).** `btn` (56 uses), `stack`
(50), `page-header` (26), `eyebrow` (21) are reused across 13 JS templates —
inlining them duplicates the same utility string dozens of times and makes the
templates the thing you now have to keep in sync. That is *less* maintainable,
not more. The strangler decision that produced component classes was correct;
this refactor tightens *how they're written*, not *whether they exist*.

## Usage inventory (measured, drives per-unit scope)

| Class | Uses | Disposition |
|-------|------|-------------|
| `btn` (+`.ghost`/`.danger`/`:disabled`) | 56 | keep — variants+states; rewrite with `@apply` |
| `stack`/`stack-tight`/`page-stack` | 50 | keep — layout composite; `@apply` |
| `input` (+`:focus`/`::placeholder`/`textarea`) | 38 | keep — stateful; `@apply` |
| `page-header`/`-actions` | 26 | keep — composite; `@apply` |
| `eyebrow` | 21 | **inline** — single-purpose type utility |
| `field` | 19 | keep — small composite; `@apply` |
| `list`/`.compact` | 16 | keep — `@apply` |
| `panel` | 15 | keep — composite w/ children |
| `meta-text` (14), `subtitle` (13) | 27 | **inline** — type one-liners |
| `shell`/`main-column`/`aside-column` | 13 | keep — core layout composite |
| `banner` (+variants) | 9 | keep — stateful; `@apply` |
| `comment` | 9 | keep — composite w/ children |
| `form-grid` (+`.columns-2`) | 9 | keep — `@apply` |
| `callout` (+`.warn`) | 8 | keep — stateful-ish; `@apply` |
| `task-meta`/`meta-row` | 8 | keep — `@apply` |
| `pill` (+variants) | 6 | keep — JS-built; `@apply` |
| `tab`/`tab-row` (5), `tab-btn` (1) | 6 | keep — JS-toggled `.active` |
| `empty-state` | 5 | **inline** — single block |
| `toolbar` | 5 | keep — composite |
| `task-notes` (4), `ctl` (3) | 7 | keep — small; `@apply` |
| `theme-toggle`, `command-palette`, `palette-item`, `modal-card`, `aside-nav` | 0–1 literal | keep — **JS-injected**, do not touch class names |

## Phases

Mirror the migration's discipline: sequential, fail-stop, one commit per unit,
`workspace/` git only, never restart launchd, never touch the outer repo.
Write-set for every phase: `workspace/app/**` only.

### Phase A — Prune & inline the one-offs (low risk)
- Delete any rule confirmed 0 uses and not JS-injected (`grep -rn` proof
  recorded per class, same as phase 3).
- Inline `eyebrow`, `subtitle`, `meta-text`, `empty-state` as utilities at
  their call sites; delete their rules.
- Commit: `tailwind: inline single-purpose type/one-off classes`.

### Phase B — `@apply` the simple components
- Rewrite `btn`(+variants), `input`(+states), `field`, `form-grid`, `list`,
  `callout`, `banner`, `task-meta`, `task-notes`, `ctl`, `pill`(+variants),
  `stack`/`page-stack` using `@apply` (+ `@variant`/`&:focus` for states).
- One commit per class-family; rebuild + verify after each.
- Commit prefix: `tailwind: @apply <family>`.

### Phase C — `@apply` the composites
- `shell`/`main-column`/`aside-column`, `page-header`, `toolbar`,
  `comment`/`panel` (+children), `modal-card`, `command-palette`/`palette-item`,
  `aside-nav`, `theme-toggle`, `tab`/`tab-row`/`tab-btn`.
- Child-selector rules (`.comment .body p`) stay as nested CSS if `@apply`
  can't express them cleanly — that's acceptable; note it inline.
- Commit per composite.

### Phase D (stretch) — collapse the token indirection
- Rename raw tokens so `@theme` holds real values (`--color-bg: #fdf6e3`) and
  update every `var(--bg)` → `var(--color-bg)` (and the dark override blocks).
- Highest blast radius; do only after A–C are green, as its own reviewable
  commit. Skippable — A–C already deliver most of the cleanliness.

## Verification (every unit, non-negotiable)

The migration's weak point was eyeballing screenshots. This plan proves
equivalence numerically:

1. **Before** editing a unit, snapshot computed styles for the affected
   elements on each page that uses them, in **both** themes, via
   `browser_evaluate` (`getComputedStyle`) — the technique used to prove the
   base-layer dedup was byte-identical. Save to
   `prompts/state/refactor/<unit>-before.json`.
2. Edit → `pnpm --filter @tasks/app css:build` (exit 0).
3. **After**, re-run the identical query → `<unit>-after.json`.
4. **Diff must be empty.** Any nonzero diff = the unit failed → `git checkout
   -- .`, record which property drifted, STOP.
5. Plus: `node --check` any touched `.js`; page loads 200; console clean.
6. Commit only on empty diff.

## Non-goals

- No markup restructuring beyond swapping classes/utilities.
- No behavior/JS logic changes (`js-*` hooks and `data-*` untouched).
- No new dependencies; no `tailwind.config.js` (stay CSS-first v4).
- The Workbench (`html/`) and its `tokens.css` are out of scope.

## Rough size

~15–20 commits across A–C (one per class-family/composite), D as 1. Each unit
is small and independently revertible. Expect `tailwind.src.css` to shrink from
878 lines to roughly half, with the remainder being `@apply` bodies and the
token block.
