# Tailwind-first completion plan (D2–D5)

Successor to `STRICT-REFACTOR-PLAN.md` (Phases A–D1, complete at `566770f`).
Goal: finish making `workspace/app/` **tailwind-first**, not merely
"Tailwind-as-preprocessor". Zero observable visual change throughout, proven by
the same computed-style diff gate.

## Definition of tailwind-first (for this repo)

This app has no component framework — static HTML + JS string templates +
server-emitted class names. Calibrated target:

1. **One token system, in `@theme`.** All design decisions (color ✅ done in D1,
   spacing, radius, shadow, type) are `@theme` tokens so *named utilities*
   exist. No parallel `:root` variable system.
2. **Utilities in markup are the default** for single-use styling.
3. **Component classes only for genuine contracts** — shared across many
   surfaces (`btn` ×15, `list` ×22) or an API between layers (server emits
   `pill danger`; base.js toggles `banner success`). These stay as `@apply`
   rules and keep their names.
4. **Variants over pseudo/media CSS** — `hover:`, `max-[1120px]:`.
5. **Arbitrary values only when no token should exist**
   (`w-[min(720px,100%)]` yes; `text-[13px]` ×30 no — that's a missing token).
6. **No custom utilities shadowing Tailwind's** (`.hidden` collision).

## Phases

| Phase | Scope | Exit criteria (greps — each is the next phase's entry check) |
|-------|-------|-------------------------------------------------------------|
| **D2** | Token collapse: radius + spacing raw into `@theme` with **named** utilities (`rounded-N`, spacing already named); **font** moved into `@theme` (`font-sans`, `font-mono`). **Shadows excluded** — Tailwind v4's shadow utility bakes a build-time light color into a decomposed multi-layer composite, which both breaks the byte-exact diff gate and severs the runtime dark-mode override; a raw-var `@theme` shadow would tree-shake (D1e). So `--shadow-md/lg` stay plain `:root` custom properties with raw `var(--shadow-*)` consumers. | `grep -rE 'var\(--(sp|r)-[0-9]' app/` empty · `grep -rE 'rounded-\[var' app/` empty · `grep -E 'var\(--font' app/tailwind.src.css` empty (shadow `var()` refs intentionally remain) · `:root {` block retains ONLY the `--shadow-md/lg` shadow exception (+ scrim comment) · dangling-var check clean |
| **D3** | Type scale: `@theme --text-*` (+ `--tracking-label`, `--leading-*`) defined and adopted across src+markup; token-valued arbitraries fixed (`py-[6px]`→`py-2`, `px-[12px]`→`px-4`, `top/right-[20px]`→`top-6/right-6`, `rounded-[999px]`→`rounded-full`) | `grep -rE 'text-\[1[0-6]px\]|text-\[2[048]px\]' app/` empty · `grep -rE 'tracking-\[0.08em\]|leading-\[1\.4\]' app/` empty · `grep -rE 'py-\[6px\]|px-\[12px\]|top-\[20px\]|right-\[20px\]|rounded-\[999px\]' app/` empty · dangling-var check clean |
| **D4** | Variants: the 6 raw `:hover`/`@media` blocks → `hover:`/`max-[1120px]:` variants inside `@apply`; reconcile custom `.hidden` with Tailwind's `hidden` | `grep -cE ':hover' app/tailwind.src.css` = 0 · `grep -c '@media' app/tailwind.src.css` = 0 (excluding the dark-theme `prefers-color-scheme` block, which stays) · `.hidden {` rule gone · dangling-var check clean |
| **D5** | Inline single-surface component classes (`ctl`, `modal-card`, `aside-nav`, `tab-btn`, `theme-toggle`) into their one HTML/JS home; tokenize the repeated color-mixes (`--color-bg-soft`, `--color-accent-soft`, `--color-accent-2-soft`) and adopt | the five class rules gone from src · `grep -rc 'color-mix' app/tailwind.src.css app/*.html app/views/*.js` only inside `@theme` token definitions · dangling-var check clean |

Sequencing is strict: D3 depends on D2's `@theme` structure, D4's variant
rewrites assume D3's utility strings, D5 inlines rules whose bodies D2–D4
finalized. **No parallelism.**

## Invariants (every phase)

- **Zero visual change**, proven per atomic slice: capture computed-style JSON
  (both themes via `data-theme`) before/after → byte-empty diff required.
- **The D1f lesson:** any token rename/removal must (a) grep the FULL app tree
  (`app/*.html app/views/*.js app/base.js` AND `app/tailwind.src.css`) for
  stale refs, and (b) run the dangling-var check against **built** `app.css` —
  markup arbitrary values referencing deleted tokens compute to invalid and the
  source-only greps miss them.
- **The D1e lesson:** `@theme` tokens are tree-shaken unless a *named* utility
  (or another emitted decl) references them. Arbitrary `var(--token)` refs do
  NOT force emission. Prefer named utilities; verify emission in built css.
- **Server/JS contract classes keep their names**: `pill` (+`warning/warn/danger`
  from `server/server.mjs`), `banner` (+`success/warn` from base.js), `btn`,
  `input`, `list`, `stack`, `comment`, `panel`, `callout`, `task-meta`,
  `task-notes`, `field`, `form-grid`, `toolbar`, `page-header`, `tab`,
  `modal-backdrop`, `command-palette`, `palette-*`. All `js-*` hooks untouched.
- Ledger: append one line per slice to `prompts/state/refactor/LEDGER.md`.
- Checkpoints: on success each phase writes
  `prompts/state/tailwind-first/phase-DN.done` (see phase files for content).

## Dangling-var check (canonical, referenced by every phase)

```bash
cd ~/repos/tasks/workspace && python3 - <<'PY'
import re
css = open("app/app.css").read()
used = set(re.findall(r'var\((--[a-zA-Z0-9-]+)', css))
defined = set(re.findall(r'(--[a-zA-Z0-9-]+)\s*:', css))
# --tw-* and --default-* are Tailwind framework internals: never defined in
# our tokens, always emitted WITH an inline fallback (e.g.
# `var(--default-font-feature-settings, normal)`), so they compute correctly
# and cause no visual change. The `font-sans`/`font-mono` utilities always
# emit the --default-* set. Exclude both prefixes — only OUR own dangling
# tokens are a real defect.
FRAMEWORK = ('--tw-', '--default-')
dangling = {v for v in used - defined if not v.startswith(FRAMEWORK)}
print("DANGLING:", sorted(dangling) if dangling else "none")
PY
```

Must print `DANGLING: none`.
