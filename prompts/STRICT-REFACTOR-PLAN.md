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
  document.documentElement.setAttribute('data-theme', theme);
  const PROPS = [
    'display','position','margin','padding','width','maxWidth','height','minHeight',
    'backgroundColor','color','borderWidth','borderStyle','borderColor','borderRadius',
    'fontFamily','fontSize','fontWeight','lineHeight','letterSpacing','textAlign',
    'gap','gridTemplateColumns','flexDirection','flexWrap','alignItems','justifyContent',
    'boxShadow','opacity','cursor','zIndex','textTransform','overflowX','overflowY','whiteSpace'
  ];
  const out = {};
  for (const sel of SELECTORS) {
    const el = document.querySelector(sel);
    if (!el) { out[sel] = 'MISSING'; continue; }
    const s = getComputedStyle(el);
    out[sel] = Object.fromEntries(PROPS.map(p => [p, s[p]]));
    // include the ::placeholder / :focus pseudo where relevant by toggling below
  }
  return out;
}
```

Notes:
- For **stateful** selectors capture the state too: focus an `.input` and re-read
  (`el.focus()`), toggle `.active` on a tab, hover-simulate where a `:hover`
  rule exists (set the class the rule keys on, or assert the rule text is
  preserved when hover can't be forced headless).
- For **JS-injected** classes (`theme-toggle`, `command-palette`, `palette-item`,
  `modal-backdrop`) trigger the injection first (open palette via `Cmd+.`, etc.)
  so the element exists to measure.
- If a selector is `MISSING` on a page it shouldn't be, that's a capture bug —
  fix the page choice, don't proceed on partial data.

## Atomic worklist (ordered low→high risk)

Each row is one atomic change = one loop iteration = one commit. `pages` are the
representative pages to measure (pick the ones that actually render the class;
where a class is global, `/` + one content page suffice).

### Phase A — audit + inline one-offs

| id | atomic change | selectors to verify | pages |
|----|---------------|--------------------|-------|
| A0 | **Audit only** (no edit, no commit): `grep -rn` every class in `tailwind.src.css`; list any with 0 refs AND not JS-injected. Feeds A1a…. | — | — |
| A1x | For each truly-dead class found in A0: delete its rule (one commit each) | the page that *used* to have a sibling; assert layout of neighbors unchanged | per class |
| A2 | Inline `.eyebrow` (21 uses) as utilities at call sites; delete rule | `.eyebrow` | inbox, dashboard, settings |
| A3 | Inline `.subtitle` (13) | `.subtitle` | dashboard, weekly-review |
| A4 | Inline `.meta-text` (14) | `.meta-text` | inbox, project |
| A5 | Inline `.empty-state` (5) | `.empty-state` | someday, ready |

### Phase B — `@apply` the simple components (one family per row)

| id | family (rewrite raw CSS → `@apply`) | selectors to verify | pages |
|----|-------------------------------------|--------------------|-------|
| B1 | `.btn` + `.ghost` `.danger` `:disabled` | `.btn`, `.btn.ghost`, `.btn.danger`, disabled `.btn` | dashboard, inbox |
| B2 | `.input` + `:focus` `::placeholder` `textarea.input` `select.input` | `.input`, focused `.input`, `textarea.input`, `select.input` | capture, inbox |
| B3 | `.field` + `label` | `.field`, `.field label` | capture, inbox |
| B4 | `.form-grid` + `.columns-2` | `.form-grid`, `.form-grid.columns-2` | inbox |
| B5 | `.list` + `.compact` | `.list`, `.list.compact` | inbox, today |
| B6 | `.callout` + `.warn` | `.callout`, `.callout.warn` | dashboard |
| B7 | `.banner` + `.success` `.warn` | `.banner`, `.banner.success`, `.banner.warn` | settings |
| B8 | `.task-meta` / `.meta-row` | `.task-meta`, `.meta-row` | inbox, project |
| B9 | `.task-notes` | `.task-notes` | waiting, someday |
| B10 | `.ctl` + `.ctl .input` | `.ctl`, `.ctl .input` | dashboard |
| B11 | `.pill` + `.success` `.warning` `.warn` `.danger` `.info` | each `.pill.<variant>` | dashboard |
| B12 | `.stack` / `.page-stack` / `.stack-tight` | each | most pages |

### Phase C — `@apply` the composites (one per row)

| id | composite | selectors to verify | pages |
|----|-----------|--------------------|-------|
| C1 | `.shell` / `.main-column` / `.aside-column` (+ `@media` collapse + `.no-aside`) | each, at wide AND ≤1120px width (`browser_resize`) | dashboard, capture |
| C2 | `.page-header` / `.page-header-actions` | each | dashboard, project |
| C3 | `.toolbar` (+ `.grow`, `.stack > .toolbar`) | `.toolbar` | dashboard |
| C4 | `.comment` / `.panel` (+ `header`,`.body`,`.who`,`.label`, comment typography) | each child selector | inbox |
| C5 | `.modal-card` (+ `header`,`.body`) | each | inbox (open editor) |
| C6 | `.command-palette` / `.palette-panel` / `.palette-list` / `.palette-item`(+`.active`,`.empty`) / `.modal-backdrop` | each (open palette first) | any (Cmd+.) |
| C7 | `.aside-nav` (title, `ul`,`li`,`a`,`a:hover`,`a.active`) | each | dashboard |
| C8 | `.theme-toggle` (+ `:hover`) | `.theme-toggle` | any |
| C9 | `.tab-row`/`.tab`(+`.active`) and `.tab-btn`(+`.active`,`.count`) | each, with `.active` toggled | weekly-review, dashboard |

### Phase D — stretch, do last, only if A–C green

| id | atomic change | verify |
|----|---------------|--------|
| D1 | Collapse token indirection: `@theme` holds raw values (`--color-bg:#fdf6e3`), rewrite every `var(--bg)`→`var(--color-bg)` incl. dark override blocks. Single commit. | full-page computed sweep on ALL 13 pages × both themes; empty diff required |

## Ledger

Keep `prompts/state/refactor/LEDGER.md`: one line per atomic id — `id · commit
SHA · diff EMPTY · pages checked`. On completion write a `REFACTOR-COMPLETE.md`
(like `RUN-COMPLETE.md`): commits, `git diff --stat` from the pre-refactor SHA,
final `tailwind.src.css` line count, anything skipped.

## Non-goals

No markup restructuring beyond class↔utility swaps; no JS/behavior changes
(`js-*` hooks, `data-*` untouched); no new deps; no `tailwind.config.js` (stay
CSS-first v4); Workbench `html/` + its `tokens.css` out of scope.
