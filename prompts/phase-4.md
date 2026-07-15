# Phase 4 — Collapse & cleanup

Finish the strangler: fold the Tailwind output into `app.css`, remove the
remaining hand-written CSS and dead links, update the docs.

## Preconditions (FAIL if false)

1. `prompts/state/phase-3.done` exists; workspace git tree clean.
2. `pnpm --filter @tasks/app css:build` exits 0.
3. Count what's left in `workspace/app/app.css`. Expected: only rules that
   phase 3 could not migrate (should be near zero, plus the block ported from
   index.css in phase 2 — which phase 3 units should have migrated too as they
   converted `.btn`/`.input` usage). If >100 lines remain, something in phase 3
   was skipped: examine each remaining rule and either (a) it's genuinely
   unused → safe to delete, or (b) it's still referenced → FAIL and report
   which classes phase 3 missed. `grep -rn` each remaining class name across
   `workspace/app/` to decide.

## Work

1. **Absorb leftovers:** move any still-referenced `app.css` rules into
   `tailwind.src.css` `@layer components`. Delete unused ones. Target:
   `app.css` (hand-written) is empty.
2. **Collapse the output:** change the build to emit `app.css` directly:
   - `app/package.json` scripts: `-o app.css` (both `css` and `css:build`).
   - Delete `app/tw.css`.
   - In all 13 pages, remove the `<link href="/tw.css">` line — each page now
     links exactly `tokens.css` + `app.css`.
   - `pnpm --filter @tasks/app css:build` → app.css is now the built artifact.
     Add a leading comment marker if the CLI supports it; otherwise rely on the
     package.json description (step 4).
3. **Dead link:** remove the `/assets/current-tasks.css` `<link>` from
   `dashboard.html` (it 404s; the file doesn't exist anywhere).
4. **Docs:**
   - `app/package.json` `description`: replace "No build step." with
     "CSS is built by Tailwind CLI (`pnpm --filter @tasks/app css`); the built
     app.css is committed. No runtime build."
   - `workspace/CLAUDE.md`: update the `app/` row and the Commands section
     with the `css` / `css:build` scripts and the committed-artifact rule
     ("edit `tailwind.src.css`, never `app.css`").
   - Do NOT touch the outer repo's CLAUDE.md files.
5. **Preview mockups decision (pre-made):** leave `html/*.preview.html` alone —
   they're outer-repo design references, out of scope.
6. **Verify:**
   - `grep -rn 'tw.css' workspace/app/` → no hits.
   - `grep -rn 'current-tasks.css' workspace/app/` → no hits.
   - curl 200: `/`, `/app.css`, `/assets/tokens.css`; curl `/tw.css` → 404.
   - Playwright: load all 13 pages (`/`, `/inbox.html`, `/waiting.html`,
     `/someday.html`, `/today.html`, `/ready.html`, `/tickler.html`,
     `/project.html`, `/projects.html`, `/settings.html`,
     `/weekly-review.html`, `/capture.html`, `/index.html`) — each returns 200,
     renders its shell, console free of errors/404s.
7. **Commit:**
   - `git add -A`
   - `git commit -m "tailwind: collapse tw.css into built app.css, drop dead links, update docs"`

## Checkpoint

`prompts/state/phase-4.done`:

```
phase: 4
commit: <sha>
verified: app.css is the built artifact; tw.css gone PASS
verified: no page links tw.css or current-tasks.css PASS
verified: 13/13 pages load clean PASS
verified: docs updated (package.json, workspace/CLAUDE.md) PASS
```

On failure: `phase-4.FAILED` + `git checkout -- .` (restore `tw.css` from git
if you deleted it before failing).
