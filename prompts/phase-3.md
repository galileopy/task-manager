# Phase 3 — Migrate pages to Tailwind utilities (strangler)

Convert the app's markup from `app.css` classes to Tailwind utilities,
page-by-page, deleting each `app.css` rule once nothing references it. The app
must render correctly after EVERY page's conversion — this phase makes many
commits, one per unit below.

Context:
- Markup lives in `workspace/app/*.html` AND in template strings inside
  `workspace/app/views/*.js` (plus `base.js` which injects the theme toggle and
  command palette, and `commands.js`).
- ~47 distinct classes are used across views/*.js. Three sites build class
  strings dynamically (`views/dashboard.js`: `pill${…}`, `${t.cardClass}`,
  `tab-btn${…' active'}`). **Pre-made decision:** dynamic/stateful classes stay
  as small named component classes defined in `tailwind.src.css` under
  `@layer components` using `@apply` or plain CSS with token vars — do NOT
  try to interpolate utility strings.
- Shared shell (sidebar `.aside-nav`, layout columns, command palette,
  `.theme-toggle`) is used by all pages → convert once, first.
- Repeated row/card markup (task rows, pills) also stays as named component
  classes in `tailwind.src.css` — utility soup duplicated across 13 JS
  templates is worse than a component class. Rule of thumb: **used in ≥3
  places or built dynamically → component class; page-specific one-offs →
  utilities.**
- After each unit: rebuild CSS (`pnpm --filter @tasks/app css:build`).
- The launchd service picks up file changes on browser reload; never restart it.

## Preconditions (FAIL if false)

1. `prompts/state/phase-2.done` exists; workspace git tree clean.
2. `pnpm --filter @tasks/app css:build` exits 0.
3. Baseline screenshots exist (`prompts/state/screens/phase2-dashboard-*.png`).

## Work

Units, in order. For EACH unit run the per-unit loop below.

| # | Unit | Files |
|---|------|-------|
| 1 | Shell: layout, sidebar, page header, palette, theme toggle | all `*.html` shells, `base.js`, `commands.js`, shell rules in `app.css` |
| 2 | Dashboard | `dashboard.html`, `views/dashboard.js`, `views/task-editor.js` (if referenced) |
| 3 | Inbox | `inbox.html`, `views/inbox.js` |
| 4 | Simple lists | `waiting.html`+`views/waiting.js`, `someday.html`+`views/someday.js`, `today.html`+`views/today.js`, `ready.html`+`views/ready.js`, `tickler.html`+`views/tickler.js` (one commit each) |
| 5 | Projects | `project.html`+`views/project.js`, `projects.html`+`views/projects.js` |
| 6 | Settings + weekly review | `settings.html`+`views/settings.js`, `weekly-review.html`+`views/weekly-review.js` |
| 7 | Capture pages | `capture.html`+`views/capture.js`, `index.html` |

### Per-unit loop

1. **Inventory:** list every class the unit's markup uses
   (`grep -ohE 'class="[^"]+"' <files> | tr ' ' '\n' | sort -u`) and find each
   one's rule in `app.css` (or `tailwind.src.css` components from earlier units).
2. **Convert:** static presentation classes → utilities inline;
   dynamic/stateful/≥3-use classes → `@layer components` in `tailwind.src.css`
   (move the CSS, keep the class name — e.g. `.tab-btn`, `.pill`, `.task-table`
   keep their names). JS behavior hooks (`js-*` classes, `data-*`) are NOT
   styling — leave untouched.
3. **Delete** the migrated rules from `app.css`. Before deleting a rule,
   `grep -rn '<classname>' workspace/app/` to prove no OTHER page still uses it;
   if one does, leave the rule and note it for that page's unit.
4. **Check:** `node --check` every touched `.js`; `pnpm --filter @tasks/app css:build`
   exit 0; playwright: load the unit's page(s), no console errors, screenshot
   light + dark (`browser_evaluate` sets `data-theme`), and visually compare
   against how the page looked before the unit (take a "before" screenshot at
   step 0 of each unit). Structural match required: same sections, nav, rows,
   controls visible; minor px differences acceptable.
5. **Exercise one interaction** on pages that have them (dashboard: click a
   state chip and confirm the list re-renders; inbox: open a row's actions).
   Console must stay clean.
6. **Commit:** `git add -A` then
   `git commit -m "tailwind: migrate <unit>"`.

If a unit fails its checks and you cannot fix it within the unit's scope:
`git checkout -- .`, write `phase-3.FAILED` noting which unit and why, STOP.
Earlier units' commits stand — the resume run continues from the failed unit
(record `last-good-unit: <n>` in the FAILED file).

## Checkpoint

`prompts/state/phase-3.done`:

```
phase: 3
commit: <sha of final unit commit>
verified: units 1-7 each committed, page loads clean light+dark PASS
verified: app.css rules deleted per unit (remaining lines: <n>) PASS
verified: node --check all views/*.js PASS
verified: interaction smoke (dashboard chips, inbox actions) PASS
```

Also record per-unit commit SHAs in the file.
