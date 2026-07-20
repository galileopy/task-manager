# Phase N1 — Dashboard: render Notes + annotations as regular text under the title

Taskwarrior task `ae0b2748`. One phase, fail-stop, unattended.

## Common context (read once, obey always)

- Repo: `~/repos/tasks/workspace`, branch **`main`** (verify with
  `git branch --show-current`; NEVER switch or create branches).
- You are unattended. Anything this prompt does not cover → **Fail-stop**
  (bottom); do not improvise scope.
- **Safety — the real store is live.** The launchd service on
  **`http://localhost:1024`** fronts the REAL Taskwarrior store. Do **not** POST/
  PATCH/DELETE against it, never click write buttons on it, and never run
  `launchctl` / restart it. (Editing `server.mjs` triggers launchd's own
  `--watch` reload — that is fine and expected; just don't invoke launchctl
  yourself.) The e2e suite runs against an isolated disposable store on
  `:4199`; just run `pnpm test:e2e`.
- **Writes allowed ONLY in**: `server/server.mjs`, `elm-spike/src/Dashboard.elm`,
  the compiled `app/dashboard-elm.js`, `app/tailwind.src.css` + built
  `app/app.css`, and this phase's state files under `prompts/state/notes/`.
  Everything else — other Elm modules, other pages' HTML, other `server/`
  files, `app/base.js`, **`e2e/` (READ-ONLY)** — is off limits.
- **Behavior-frozen gate**: `pnpm test:e2e` is **55/55** now and must stay
  **55/55**. Selectors the suite depends on MUST remain: `td.c-desc span.desc`
  (title), the row forms `form.annot-form` / `input.annot-input` /
  `button.annot-toggle` / the `tick-*` set / `button.menu-toggle` /
  `.copy-id` / `button.tab-btn`. No test selects the annotation *display*
  element, so you may restyle that freely. If a test fails, your change is
  wrong — fix the code, never the test → else Fail-stop.
- Elm compile (npx does NOT work):
  ```bash
  cd ~/repos/tasks/workspace/elm-spike
  ELM=$(find ../node_modules/.pnpm/elm* -name elm -type f -path '*bin*' | head -1)
  "$ELM" make src/Dashboard.elm --optimize --output=../app/dashboard-elm.js
  ```
- CSS: `pnpm --filter @tasks/app css:build` from the workspace root. Edit
  `app/tailwind.src.css`, NEVER `app/app.css`.
- Count compile-fix iterations; report honestly.

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # main
git status --porcelain                        # empty
test ! -f prompts/state/notes/phase-N1.done
pnpm test:e2e 2>&1 | tail -1                  # 55 passed — green BEFORE you touch anything
```

Read: `server/server.mjs` `decorateTask` (~line 130) and `metaBits`/pills
helpers; `elm-spike/src/Dashboard.elm` — the `DashTask` type alias (~line 69),
its decoder `taskDecoder` (~line 518, uses `Json.Decode.Pipeline.required`),
the `c-desc` cell in `taskRow` (~line 1053: `desc-line` → `pillsRow` →
`annotationsView`), and `annotationsView` (~line 1210).

## Background — what exists vs what's rendered

The task's freeform Notes field is the `gtdnote` UDA (the GTD REST API already
serializes it as `notes`). The **dashboard view model does not include it** —
`decorateTask` builds `metaBits`/`pills`/`annotations` but never reads
`t.gtdnote`, and Elm's `DashTask` has no notes field. Annotations DO flow to
the client and render, but with a highlighted treatment (left border, muted
caption). This phase surfaces Notes and makes both read as plain prose.

## The change

1. **Server** (`decorateTask`): add `notes: t.gtdnote ?? null` to the returned
   view-model object. That is the only server edit — the field must always be
   present in the payload (null when the task has no note).
2. **Elm decoder**: add `notes : Maybe String` to `DashTask`; decode with
   `required "notes" (D.nullable D.string)` (keep pipeline order matching the
   record). 
3. **Render Notes** in the `c-desc` cell, immediately under the title line
   (after `desc-line`, before `pillsRow`): when `notes` is a non-empty string,
   a plain text block — **regular body font, normal weight, foreground text
   colour, NOT highlighted, NOT a pill, NOT bordered**. It should read like an
   ordinary description paragraph under the bold title, with a little vertical
   space. Empty/absent → render nothing (`text ""`). Use Elm `text` (auto-
   escaped) — Notes is a plain string, not HTML.
4. **Annotations** (`annotationsView`): restyle from the current highlighted
   left-border/muted-caption look to the **same plain regular-text treatment**
   as Notes — ordinary prose under the title, visually subordinate to the title
   but not decorated. KEEP `rawHtml` for annotation content (annotations carry
   pre-escaped HTML links — do not switch to `text`). Keep them after the
   pills/notes.

Pick clear class names (e.g. `body-note`) and style in `tailwind.src.css`.
Compile Dashboard; rebuild css. `pnpm test:e2e` → 55/55. Commit once:
`dashboard: render notes + annotations as plain text under the title`.

## ACCEPTANCE COMMANDS (orchestrator re-runs verbatim — do not trust your own report)

```bash
cd ~/repos/tasks/workspace
pnpm test:e2e 2>&1 | tail -1                  # 55 passed
git status --porcelain                        # empty (one commit made)
git diff HEAD~1..HEAD --name-only              # server/server.mjs, Dashboard.elm, dashboard-elm.js, tailwind.src.css, app.css — nothing else
git diff HEAD~1..HEAD --stat -- e2e/ app/base.js app/*.html  # empty
grep -n "notes" server/server.mjs             # notes added to decorateTask
grep -n "notes" elm-spike/src/Dashboard.elm   # field + decoder + render
```

## POST-RUN CHECK / report

Write `prompts/state/notes/phase-N1.done` with: commit SHA, compile-fix
iteration count, `RESULT: PASS`. Then report one line:
`PHASE N1 RESULT: PASS — <SHA>, iters: <n>, 55/55`.

## Fail-stop

`git checkout -- .`, write `prompts/state/notes/phase-N1.FAILED` with the
reason, report `PHASE N1 RESULT: FAIL — <reason>`. No `.done`. Leave no dirty
tree.
