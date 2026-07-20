# Phase C2 — Dashboard: copy-id button feedback (spinner → "copied" → reset)

Taskwarrior task `440d1d98`-adjacent follow-up on the copy-id button shipped in
C1. One phase, fail-stop, unattended.

## Common context (read once, obey always)

- Repo: `~/repos/tasks/workspace`, branch **`main`** (verify with
  `git branch --show-current`; NEVER switch or create branches).
- You are unattended. Any situation this prompt does not cover → **Fail-stop**
  (bottom); do not improvise scope.
- **Safety — the real store is live.** The launchd service on
  **`http://localhost:1024`** fronts the REAL Taskwarrior store. Do **not** POST/
  PATCH/DELETE against it, never click write buttons on it, never restart it.
  The e2e suite runs itself against an isolated disposable store on `:4199`;
  just run `pnpm test:e2e`.
- **Writes allowed ONLY in**: `elm-spike/src/Dashboard.elm`, the compiled
  `app/dashboard-elm.js`, **`app/dashboard.html`** (the inline `<script>` that
  wires the Elm ports — you WILL edit this to add the inbound port handler),
  `app/tailwind.src.css` + built `app/app.css`, and this phase's state files
  under `prompts/state/copy-id/`. Everything else — other Elm modules, other
  pages' HTML, `server/`, `app/base.js`, **`e2e/` (READ-ONLY)** — is off limits.
- **Behavior-frozen gate**: `pnpm test:e2e` is **55/55** now and must stay
  **55/55**. No e2e test drives the copy button, so this should need no test
  change. If a test fails, your change is wrong — fix the code, never the test.
  A change that "needs" an e2e edit is out of scope → Fail-stop. (Do NOT add a
  new clipboard e2e test — headless clipboard permissions are out of scope
  here; the copy path stays manually verified.)
- Elm compile (npx does NOT work):
  ```bash
  cd ~/repos/tasks/workspace/elm-spike
  ELM=$(find ../node_modules/.pnpm/elm* -name elm -type f -path '*bin*' | head -1)
  "$ELM" make src/Dashboard.elm --optimize --output=../app/dashboard-elm.js
  ```
- CSS: `pnpm --filter @tasks/app css:build` from the workspace root. Edit
  `app/tailwind.src.css`, NEVER `app/app.css`. Tailwind v4 utilities like
  `animate-spin` are available.
- Count compile-fix iterations and report honestly.

## PRE-RUN CHECK

```bash
cd ~/repos/tasks/workspace
git branch --show-current                     # main
git status --porcelain                        # empty
test ! -f prompts/state/copy-id/phase-C2.done
pnpm test:e2e 2>&1 | tail -1                  # 55 passed — green BEFORE you touch anything
```

Read `elm-spike/src/Dashboard.elm` around: the ports block (`port copyUuid`,
`~line 219`), `type Msg` / `CopyUuid`, the `update` for `CopyUuid`
(`~line 376`, currently `( Loaded state, copyUuid uuid )`), `subscriptions`
(currently `\_ -> Sub.none`, `~line 1193`), and `taskRow`'s `c-copyid` cell
(`~line 986`). Read `app/dashboard.html`'s inline `<script>` — the
`app.ports.copyUuid.subscribe((uuid) => navigator.clipboard.writeText(uuid));`
line is what you extend.

## The change — copy feedback, success-gated

Resting state of the copy-id button is unchanged: it shows the short uuid.
Add a three-stage feedback cycle driven by the ACTUAL clipboard result:

1. **On click** → the clicked row's button enters a **copying** state showing a
   small spinner (Tailwind `animate-spin` on a bordered `<span>` — no icon set
   exists, build the spinner in CSS). Fire the existing `copyUuid` port.
2. **On real success only** → the button shows **"copied"** in green
   (use the `--color-success` token; give it a `.copy-id.is-copied` style or
   similar). This MUST be gated on the clipboard write actually resolving —
   see the port contract below.
3. **After a short delay** (~1200–1500ms) → transition back to the resting
   short-uuid label.

Only ONE button is ever in copying/copied state at a time (track the active
uuid + stage in the model, mirroring how `menuUi : Maybe String` is threaded
through `taskRow` and the two section renderers). A new click elsewhere
supersedes the previous.

### Port contract (this is the crux of "only if actually copied")

- Add an **inbound** port to Dashboard.elm, e.g.
  `port copyDone : (String -> msg) -> Sub msg`, delivering the uuid that was
  successfully copied.
- Wire `subscriptions` to it (replace `\_ -> Sub.none`) → a `CopyDone String`
  Msg.
- In `app/dashboard.html`, change the `copyUuid` subscriber to resolve the
  promise and only signal success back:
  ```js
  app.ports.copyUuid.subscribe((uuid) => {
    navigator.clipboard.writeText(uuid).then(
      () => app.ports.copyDone.send(uuid),
      () => {}   // failure: no feedback, button silently returns to resting
    );
  });
  ```
- The timed reset (stage 3) uses `Process.sleep` + `Task.perform` (both in
  elm/core — no new package) to fire a `CopyReset String` Msg; on reset, only
  clear if the active uuid still matches (a newer copy must not be cancelled by
  an older row's timer).

Compile Dashboard; rebuild css. `pnpm test:e2e` → 55/55. Commit once:
`dashboard: copy-id success feedback (spinner → copied → reset)`.

## ACCEPTANCE COMMANDS (orchestrator re-runs verbatim — do not trust your own report)

```bash
cd ~/repos/tasks/workspace
pnpm test:e2e 2>&1 | tail -1                  # 55 passed
git status --porcelain                        # empty (one commit made)
git diff HEAD~1..HEAD --name-only              # Dashboard.elm, dashboard-elm.js, dashboard.html, tailwind.src.css, app.css — and NOTHING else
git diff HEAD~1..HEAD --stat -- e2e/ server/ app/base.js  # empty
grep -n "port copyDone\|copyDone\|Process.sleep\|CopyReset\|CopyDone" elm-spike/src/Dashboard.elm  # inbound port + timed reset present
grep -n "copyDone.send\|writeText" app/dashboard.html  # success-gated wiring present
```

## POST-RUN CHECK / report

Write `prompts/state/copy-id/phase-C2.done` with: commit SHA, compile-fix
iteration count, `RESULT: PASS`. Then report one line:
`PHASE C2 RESULT: PASS — <SHA>, iters: <n>, 55/55`.

## Fail-stop

`git checkout -- .`, write `prompts/state/copy-id/phase-C2.FAILED` with the
reason, report `PHASE C2 RESULT: FAIL — <reason>`. No `.done`. Leave no dirty
tree.
