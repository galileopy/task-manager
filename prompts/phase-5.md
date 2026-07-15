# Phase 5 — Full visual + functional verification

Final gate. No code changes expected — this phase only verifies and reports.
If it finds a defect it FIXES only clear, small regressions (a missed class, a
wrong utility) and re-verifies; anything structural → FAIL.

## Preconditions

1. `prompts/state/phase-4.done` exists; workspace git tree clean.
2. `curl -so /dev/null -w '%{http_code}' localhost:1024/` = 200.

## Work

Use the playwright-headless MCP tools throughout.

1. **Matrix:** all 13 pages × light + dark. For each page:
   - `browser_navigate` → the page.
   - Light: `browser_evaluate` →
     `document.documentElement.setAttribute('data-theme','light')`, screenshot
     to `prompts/state/screens/final-<page>-light.png`.
   - Dark: same with `dark`, screenshot `final-<page>-dark.png`.
   - `browser_console_messages`: zero errors, zero 404s.
   - `browser_snapshot`: the page's core landmarks exist (sidebar nav, page
     h1, main content region).
2. **Functional smoke (dashboard, the richest page):**
   - Capture form: type a description `phase5 smoke test task`, submit;
     confirm the task appears in the Inbox tab (state chips). Then delete it
     via the API to leave no trace:
     find its uuid in `GET /api/v1/dashboard` JSON and call the app's delete
     route (check `server/server.mjs` / `server/gtd/api.mjs` for the exact
     route; if none exists, run
     `task rc:$HOME/repos/tasks/.taskrc rc.confirmation=off <uuid> delete`).
   - State chips switch lists; project/tag/sort selects re-render; URL
     querystring updates.
   - Command palette opens (keyboard shortcut per `base.js`) and closes.
   - Theme toggle button flips `data-theme` and persists (localStorage).
3. **Per-view render check:** every other page shows either rows or its
   designed empty state — no blank main region, no raw `${…}` leaking into
   the DOM (grep the snapshot text for `${`).
4. **Weight sanity:** report byte sizes of `app.css` (built) vs the phase-0
   versions of `app.css`+`index.css` (`git show <phase-0-sha>:app/app.css | wc -c`).
   No threshold — record only.
5. **Verdict table:** per page × theme: PASS / PASS-with-note / FAIL.
   - PASS-with-note: cosmetic drift (spacing/rounding a few px off) — describe it.
   - FAIL: missing content, unstyled regions, console errors, broken interaction.
   Any FAIL you can attribute to one small missed conversion: fix it in
   `tailwind.src.css` or the page, rebuild, re-verify, and commit as
   `"tailwind: phase-5 fix — <what>"`. More than 3 such fixes, or any fix that
   requires structural work: stop, FAIL the phase.

## Checkpoint

`prompts/state/phase-5.done`:

```
phase: 5
commit: <sha — phase-4's sha if no fixes were needed>
verified: 13 pages x 2 themes screenshot + console clean <n>/26 PASS
verified: dashboard functional smoke (capture/chips/palette/theme) PASS
verified: no template leakage PASS
fixes: <list, or none>
weight: app.css <bytes> (was <bytes>)
verdict:
  dashboard light PASS
  dashboard dark PASS
  ... (all 26 rows)
```

On failure: `phase-5.FAILED` with the verdict table as far as it got and the
defect details. Leave any committed fixes in place (they're improvements);
just report honestly what still fails.
