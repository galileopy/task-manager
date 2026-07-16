# Elm migration plan (E1–E5) — Sonnet executor experiment

Successor to the tailwind-first run (D2–D5, complete). Goal: migrate all
`app/` pages from imperative JS views to Elm, following the two proven spikes
(`elm-spike/src/Tickler.elm`, `Inbox.elm`, both on branch `elm-spike`).

**This run is also an experiment**: every phase agent is dispatched on
**Sonnet** (Tickler was written by Fable, Inbox by Opus, both with 0
compile-fix iterations). Each agent must report its compile-fix iteration
count honestly; the orchestrator records it in `RUN-LOG.md`. The hypothesis
under test: Elm's compiler compensates for a smaller executor model.

## Ground state

- Branch: `elm-spike` in `~/repos/tasks/workspace` (its own git repo).
- Done: `Tickler.elm` (list page pattern), `Inbox.elm` (modal/form pattern),
  host pages `tickler-elm.html` / `inbox-elm.html`, compiled JS committed.
- Elm binary (npx does NOT work):
  `ELM=$(find ../node_modules/.pnpm/elm* -name elm -type f -path '*bin*' | head -1)`
  then `"$ELM" make src/<Module>.elm --optimize --output=../app/<page>-elm.js`
  from `elm-spike/`.
- The launchd server on :1024 must NEVER be restarted. Static files reload live.
- The Taskwarrior store behind the API is REAL user data: agents may GET
  freely; **never POST/PATCH/DELETE and never click write-action buttons**.
  Write code paths ship implemented but unexercised; the human smoke-tests them.

## Phases

| Phase | Scope | Exit criteria |
|-------|-------|---------------|
| **E1** | Shared foundation: extract `Api.elm` (request helpers, Task type + decoder), `Ui.elm` (metaTag/metaFragments, banner, action-button row, empty-state), `Dates.elm` (elm/time-based "Jul 16, 2026" formatting — fixes the ISO-date spike deviation; needs `Time.Month` → name mapping and a `Posix` from ISO-8601 parse via `rtfeldman/elm-iso8601-date-strings`). Refactor `Tickler.elm` + `Inbox.elm` onto the shared modules. | All modules compile `--optimize`; both existing pages still render (playwright, console-clean); dates on both pages show "Jul 16, 2026" style; no duplicated decoder/meta logic left in page modules. |
| **E2** | Simple list pages: `Today.elm`, `Someday.elm`, `Waiting.elm`, `Ready.elm` (port of views/{today,someday,waiting,ready}.js + host pages `<page>-elm.html`). One commit per page. | 4 modules compile; 4 host pages render real data (playwright), console-clean; row actions present (unexercised). |
| **E3** | Form/detail pages: `Capture.elm`, `Settings.elm`, `Projects.elm`, `ProjectDetail.elm`, `WeeklyReview.elm`. Capture is a form POST page — implement, don't exercise. One commit per page. | 5 modules compile; pages render (playwright), console-clean; weekly-review tabs switch client-side. |
| **E4** | `Dashboard.elm` — the hardest page (437-line JS): querystring-persisted state/project/sort controls, pinned In-progress section, unified list, annotate + tick inline forms. Querystring sync needs `Browser.application`-style URL handling or ports; prefer flags-in + `history.replaceState` via one small port (documented). | Compiles; tab/filter/sort interactions work client-side against real GET data (playwright, safe — filters are read-only); querystring updates on control clicks; console-clean. |
| **E5** | Cutover: original 13 `*.html` pages swap their `<script type="module" src="/views/*.js">` for the Elm mounts (keeping original filenames/URLs — `-elm.html` scaffolds removed); delete `app/views/*.js` and the now-dead exports in `base.js` (keep palette/theme/nav — they stay JS); add `@source "../elm-spike/src/*.elm"` to `tailwind.src.css` and rebuild `app.css` (Elm class strings must be scanned). | All 13 canonical URLs render via Elm (playwright ×13, both themes, console-clean); `app/views/` deleted; dangling-var check clean; `git status` clean. |

Sequencing strict: E1 before all (shared modules), E2–E3 may not be
parallelized (single store of ledger/state files), E4 after E3, E5 last.

## Invariants (every phase)

- Branch `elm-spike` only. `git status --porcelain` empty at slice end.
- One commit per module/page slice, message `elm: <slice>`.
- Compile gate: `elm make --optimize` exit 0. Report compile-fix iteration
  count per slice in the final message AND as a ledger line.
- Render gate: playwright navigate → real data visible, zero console errors
  (favicon 404 excepted), both themes for E5.
- NO writes to the task store; no server restarts; no launchd changes.
- Ledger: append `- <slice> · <sha> · iters:<n> · <notes>` to
  `prompts/state/elm-migration/LEDGER.md`.
- Checkpoint: phase writes `prompts/state/elm-migration/phase-EN.done`
  (commit SHAs + iteration counts + `RESULT: PASS`) or `phase-EN.FAILED`.

## Dangling-var check (E5 only, canonical from tailwind run)

```bash
cd ~/repos/tasks/workspace && python3 - <<'PY'
import re
css = open("app/app.css").read()
used = set(re.findall(r'var\((--[a-zA-Z0-9-]+)', css))
defined = set(re.findall(r'(--[a-zA-Z0-9-]+)\s*:', css))
dangling = {v for v in used - defined if not v.startswith(('--tw-', '--default-'))}
print("DANGLING:", sorted(dangling) if dangling else "none")
PY
```
