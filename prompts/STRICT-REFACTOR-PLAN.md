# Plan — stricter, cleaner Tailwind refactor of `@tasks/app` (verify-per-atomic-change)

Follow-up to the Tailwind migration (phases 0–5) + the token-internalization and
base-layer dedup that followed. Goal: minimize hand-written CSS in
`app/tailwind.src.css` (~878 lines: a `@layer base` block, the token block, and
~40 component classes) to a strict end state — **without a single observable
visual change**, proven numerically after each atomic step.

## The core loop (applies to EVERY atomic change below)

An **atomic change** = the smallest independently-revertible edit: one class /
one class-family, one commit. Never batch two atomic changes into one commit.
For each, in order:

1. **CAPTURE baseline.** Run the verify snippet (below) for the atomic change's
   declared **selectors** on its declared **pages**, in **both themes**. Save to
   `prompts/state/refactor/<id>-before.json`.
2. **EDIT.** Make only this atomic change in `tailwind.src.css` and, if inlining,
   the specific markup sites. Nothing else.
3. **BUILD.** `pnpm --filter @tasks/app css:build` → must exit 0.
4. **CAPTURE after.** Re-run the identical verify snippet →
   `prompts/state/refactor/<id>-after.json`.
5. **DIFF GATE.** `diff <id>-before.json <id>-after.json` must be **empty**.
   Non-empty → the change altered rendering → `git checkout -- .`, record the
   drifted property in `prompts/state/refactor/<id>.FAILED`, and **STOP the
   whole run** (fail-stop; a human decides).
6. **STATIC checks.** `node --check` every touched `.js` (exit 0); the atomic
   change's pages return 200; browser console error-free.
7. **COMMIT.** Only on an empty diff + clean static checks. One commit,
   message `tailwind: <atomic description>`.

Rules inherited from the migration: `workspace/` git only; write-set is
`workspace/app/**` (+ `prompts/state/refactor/**` for the JSON); never restart
launchd; never touch the outer repo; unattended = fail-stop, never improvise.

## The verify snippet (reusable, identical every step)

`browser_evaluate` with this function; call once per theme (`light`, `dark`).
`SELECTORS` is the atomic change's declared selector list. The property set is
fixed so diffs are apples-to-apples across every step.

```js
(SELECTORS, theme) => {
  // Always set the theme EXPLICITLY ('light' or 'dark') — never remove the
  // attribute: a bare removal falls into the :root:not([data-theme="light"])
  // prefers-dark branch depending on headless color-scheme emulation.
  document.documentElement.setAttribute('data-theme', theme);
  const PROPS = [
    'display','position','margin','padding','width','maxWidth','height','minHeight',
    'backgroundColor','color','borderWidth','borderStyle','borderColor','borderRadius',
    'fontFamily','fontSize','fontWeight','lineHeight','letterSpacing','textAlign',
    'gap','gridTemplateColumns','flexDirection','flexWrap','alignItems','justifyContent',
    'boxShadow','opacity','cursor','zIndex','textTransform','overflowX','overflowY','whiteSpace'
  ];
  const out = {};
  for (const item of SELECTORS) {
    // item = "selector" or ["selector", "::placeholder"] — pseudo-elements
    // need the 2nd getComputedStyle argument; el.focus() alone never yields
    // placeholder styles.
    const [sel, pseudo] = Array.isArray(item) ? item : [item, null];
    const els = [...document.querySelectorAll(sel)];   // ALL instances, not
    if (!els.length) { out[sel] = 'MISSING'; continue; } // just the first —
    out[(pseudo ? sel + pseudo : sel)] = els.map(el => { // a botched inline at
      const s = getComputedStyle(el, pseudo);            // the 2nd occurrence
      return Object.fromEntries(PROPS.map(p => [p, s[p]])); // must fail the gate
    });
  }
  return out;
}
```

Notes:
- For **stateful** selectors capture the state too: focus an `.input` and
  re-read (`el.focus()`); for `:disabled` set `el.disabled = true` first (no
  button is disabled at rest on any page); toggle `.active` on a tab.
- For **`::placeholder`** pass `[".input", "::placeholder"]` pairs — see the
  snippet comment; the bare-selector form silently skips placeholder rules.
- For **`:hover`** rules (`.aside-nav a:hover`, `.theme-toggle:hover`,
  `.tab:hover`, `.tab-btn:hover`): use the playwright `browser_hover` tool —
  it works headless — then capture. Do NOT fall back to "assert the rule text
  is preserved": the `@apply` rewrite *changes* the rule text by design, so a
  text comparison guarantees a false failure.
- For **JS-injected** classes (`theme-toggle`, `command-palette`,
  `palette-panel`, `palette-list`, `palette-item`, `palette-empty`, and the
  `banner success`/`banner warn` variants built by base.js `showBanner`)
  trigger the injection first: open the palette via Cmd+., trigger a banner
  (e.g. submit an invalid capture form → WARN, or set the class directly in
  the snippet), so the element exists to measure.
- **`modal-backdrop` is NOT JS-injected** — it is literal markup
  (`inbox.html`, `<div class="modal-backdrop js-modal" hidden>`). Remove the
  `hidden` attribute (open the editor modal) before capture, otherwise every
  property reads `display:none` and the diff gate is blind.
- If a selector is `MISSING` on a page it shouldn't be, that's a capture bug —
  fix the page choice, don't proceed on partial data.

## Atomic worklist (ordered low→high risk)

Each row is one atomic change = one loop iteration = one commit. `pages` are the
representative pages to measure (pick the ones that actually render the class;
where a class is global, `/` + one content page suffice).

### Phase A — audit + inline one-offs

| id | atomic change | selectors to verify | pages |
|----|---------------|--------------------|-------|
| A0 | **Audit only** (no edit, no commit): for every class in `tailwind.src.css`, grep the FULL name **and** each token separately, **and** the template strings in `base.js`/`commands.js` — several classes are only reachable via dynamically built strings (`` `banner ${variant}` ``, `palette-item`, `palette-empty`, `row-actions`) and a naive full-name grep false-flags them as dead. Confirmed-dead so far (0 refs anywhere): `.meta-row`, `.page-stack`, `.shell.no-aside`, `.meta`, `.pill.success`, `.pill.info`, `.pill.danger`. Feeds A1x. | — | — |
| A1x | For each truly-dead class from A0: delete its rule (one commit each) | the page that *used* to have a sibling; assert layout of neighbors unchanged | per class |
| A2 | Inline `.eyebrow` as utilities at ALL 21 call sites (13 pages — the *edit* set is every occurrence even though the *verify* set samples); delete rule | `.eyebrow` (all instances via querySelectorAll) | inbox, dashboard, settings |
| A3 | Inline `.subtitle` (13 uses; shares its rule with `.meta-text` — split the shared selector, leave `.meta-text` intact until A4) | `.subtitle` | dashboard, weekly-review |
| A4 | Inline `.meta-text` (14 uses; deletes the remainder of the shared rule) | `.meta-text` | inbox, project |
| A5 | Inline `.empty-state` (9 refs across inbox, someday, tickler, ready, waiting + 4 views files — edit all) | `.empty-state` | someday, ready, inbox |

### Phase B — `@apply` the simple components (one family per row)

| id | family (rewrite raw CSS → `@apply`) | selectors to verify | pages |
|----|-------------------------------------|--------------------|-------|
| B1 | `.btn` + `.ghost` `.danger` `:disabled` | `.btn`, `.btn.ghost` (dashboard); `.btn.danger` (inbox — NOT on dashboard); disabled `.btn` (set `el.disabled = true` first; none disabled at rest) | dashboard, inbox |
| B2 | `.input` + `:focus` `::placeholder` `textarea.input` `select.input` | `.input`, focused `.input`, `[".input","::placeholder"]`, `textarea.input`, `select.input` | capture, inbox |
| B3 | `.field` + `label` | `.field`, `.field label` (NOT on capture — capture uses bare `.input`) | inbox, settings |
| B4 | `.form-grid` + `.columns-2` | `.form-grid`, `.form-grid.columns-2` | inbox |
| B5 | `.list` + `.compact` | `.list` (inbox); `.list.compact` (weekly-review only — its sole home) | inbox, weekly-review |
| B6 | `.callout` + `.warn` | `.callout`, `.callout.warn` (projects.html is the only `.warn` site; `.callout` NOT on dashboard) | projects |
| B7 | `.banner` + `.success` `.warn` | `.banner`; variants are JS-built by base.js `showBanner` — trigger a banner (or set the class in-snippet) before capturing `.banner.success`/`.banner.warn` | settings |
| B8 | `.task-meta` (`.meta-row` shares the rule but is DEAD → deleted in A1x; only `.task-meta` remains to rewrite) | `.task-meta` | inbox, project |
| B9 | `.task-notes` | `.task-notes` | waiting, someday |
| B10 | `.ctl` + `.ctl .input` | `.ctl`, `.ctl .input` | dashboard |
| B11 | `.pill` + live variants only (`.warning`, `.warn`; `.success`/`.info`/`.danger` are dead → A1x) | `.pill` (dashboard), `.pill.warning` (today), `.pill.warn` (projects) | dashboard, today, projects |
| B12 | `.stack` / `.stack-tight` (`.page-stack` is dead → A1x) | each | most pages |

### Phase C — `@apply` the composites (one per row)

| id | composite | selectors to verify | pages |
|----|-----------|--------------------|-------|
| C1 | `.shell` / `.main-column` / `.aside-column` (+ `@media` collapse; `.no-aside` is dead → A1x) | each, at wide AND ≤1120px width (`browser_resize`) | dashboard, capture |
| C2 | `.page-header` / `.page-header-actions` | each | dashboard, project |
| C3 | `.toolbar` (+ `.grow`, `.stack > .toolbar`) | `.toolbar` | dashboard |
| C4 | `.comment` (+ `header`,`.body`,`.who`,`.label`, comment typography) and `.panel` (+ children) — NOTE `.panel` is NOT on inbox; verify it on projects/today | `.comment` family on inbox; `.panel` family on projects | inbox, projects |
| C5 | `.modal-card` (+ `header`,`.body`) — open the editor modal (remove `hidden` on the literal `.modal-backdrop` markup) before capture | each | inbox (open editor) |
| C6 | `.command-palette` / `.palette-panel` / `.palette-list` / `.palette-item`(+`.active`) / `.palette-empty` (sibling element — there is no `.palette-item.empty`) / `.modal-backdrop` (literal markup on inbox, un-`hidden` it) | each (open palette first via Cmd+.) | any + inbox for backdrop |
| C7 | `.aside-nav` (title, `ul`,`li`,`a`,`a:hover` via `browser_hover`,`a.active`) | each | dashboard |
| C8 | `.theme-toggle` (+ `:hover` via `browser_hover`) | `.theme-toggle` | any |
| C9 | `.tab-row`/`.tab`(+`.active`) and `.tab-btn`(+`.active`,`.count`) | each, with `.active` toggled | weekly-review, dashboard |

### Phase D — stretch, do last, only if A–C green

| id | atomic change | verify |
|----|---------------|--------|
| D1 | Collapse token indirection: `@theme` holds raw values (`--color-bg:#fdf6e3`), rewrite every `var(--bg)`→`var(--color-bg)` incl. the `prefers-color-scheme` + `[data-theme="dark"]` override blocks and the 4 `color-mix()` sites. All consumers live inside `tailwind.src.css` — nothing outside the write-set. **Explicit exemption from the one-class-per-commit rule:** the rename is only coherent as a single commit; the compensating control is the full sweep. | full-page computed sweep on ALL 13 pages × both themes; empty diff required |

## Ledger

Keep `prompts/state/refactor/LEDGER.md`: one line per atomic id — `id · commit
SHA · diff EMPTY · pages checked`. On completion write a `REFACTOR-COMPLETE.md`
(like `RUN-COMPLETE.md`): commits, `git diff --stat` from the pre-refactor SHA,
final `tailwind.src.css` line count, anything skipped.

## Non-goals

No markup restructuring beyond class↔utility swaps; no JS/behavior changes
(`js-*` hooks, `data-*` untouched); no new deps; no `tailwind.config.js` (stay
CSS-first v4); Workbench `html/` + its `tokens.css` out of scope. Never emit
Tailwind's `hidden` utility when inlining — the custom
`.hidden { display:none !important }` coexists with it and the two differ in
`!important`/cascade order; keep using the custom class.
