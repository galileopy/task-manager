# app-hs — Monomer shell spike

A throwaway spike on branch `spike/monomer-shell`. It reproduces the two pieces
of `app/base.js` that every page sits inside — the collapsible left rail and the
light/dark toggle — and nothing else. No HTTP, no task data, no command palette.

The question it exists to answer is **not** "is this nicer than Elm". It is:
can Monomer carry this shell on macOS at a quality worth porting the dashboard
onto. Everything here is disposable if the answer is no.

## Setup

No Haskell toolchain and no SDL2 were present, so this starts from zero:

```bash
./setup.sh                # ~4-6 GB, 20-40 min (GHC dominates)
. ~/.ghcup/env
cabal run tasks-shell     # first build another 20-30 min for the monomer tree
```

Versions are pinned to **GHC 9.6.7 + monomer 1.6.0.1** — the pair Stackage
LTS 22.44 builds as one set, and the only combination with evidence behind it.
Monomer's own setup docs name no GHC version, and its bounds (`base >=4.11 && <5`)
rule nothing out, so the risk was never monomer itself but its transitive tree
(nanovg, the sdl2 bindings). `setup.sh` installs the compiler half;
`cabal.project` pins the package half.

Only two C libraries are needed, `sdl2` and `glew`, which is what upstream names.
`pkg-config` is listed there as "may be needed" and on current Homebrew arrives
via the `pkgconf` formula, so the script probes for it instead of installing blind.

Note what `brew install sdl2` actually lands today: Homebrew resolves it to
**`sdl2-compat`**, an SDL2 API shim over **SDL3**, which pulls `sdl3` as a
dependency. It presents a normal `sdl2.pc` (reporting 2.32.70) linking
`-lSDL2main -lSDL2`, so Monomer's bindings see what they expect — but the actual
renderer underneath is SDL3 via a compatibility layer, which is worth remembering
if rendering or input behaves oddly.

## What the shell does

| Piece | Web original | Here |
|---|---|---|
| Rail groups | `.aside-tools` / `.aside-nav` / `.aside-actions` | `vstack` with `filler` pinning the theme button to the bottom |
| Collapse | `.nav-collapsed` on `<html>`, CSS shrinks the rail | rail `width` 220 → 56, nav list dropped from the `vstack` |
| Content stability | CSS grid keeps both columns so main never reflows | content is a fixed 860px column in a centred `box_`, so collapsing widens the gutter instead |
| Theme | `data-theme` attribute + `--color-*` tokens | `themeSwitch` over the subtree + `Palette` record in `Shell.Theme` |
| Nav items | `commands.js` | `Shell.Nav`, keyed by the web route so wiring a page later is mechanical |

Palettes are the real token values from `app/tailwind.src.css` — Solarized light
(`#fdf6e3` / `#073642` / `#268bd2`) and the blue-tinted dark with the pink accent
(`#2f4c76` / `#eee8d5` / `#e16994`).

## Known gaps, deliberately left out

These are parity items, not bugs. Each is cheap on its own; they are excluded so
the spike stays a spike.

- **No persistence.** The web app pins both toggles to `localStorage`. There is
  no browser here, so this needs a small prefs file, and the theme should also
  follow the OS until the user pins a choice (base.js watches
  `prefers-color-scheme`).
- **No command palette.** Cmd+. and its filter list are absent.
- **Unicode glyphs, not icons.** base.js inlines SVG. Monomer resolves a glyph in
  a single font with **no fallback**, so a missing codepoint renders as nothing —
  which is exactly what happened first time round: Arial covers 2792 codepoints
  and has none of U+25E7, U+2600 or U+263E. The chrome buttons now use an `Icons`
  font (Arial Unicode, 38917 codepoints, full Latin too, so glyph and label share
  one text run). The real answer is still a bundled icon font addressed by
  codepoint rather than borrowed Unicode symbols.
- **Fonts are absolute system paths**, and now four of them including a 22 MB
  Arial Unicode. Fine on this machine, wrong for anything distributable — bundle
  the TTFs, and prefer a small icon font over dragging in a 22 MB pan-Unicode one
  for three glyphs.
- **Nav does nothing.** `GoTo` moves a highlight and retitles the pane.

## Verification status

Two different levels of confidence here, worth keeping straight.

**`setup.sh` is validated.** shellcheck clean at `--severity=style`, parses under
the bash 3.2 that macOS still ships as `/bin/bash` (3.2.57), and both paths were
dry-run with every external command stubbed: a cold machine installs everything
in order, and a warm one skips each step whose artifact already exists and only
re-runs the idempotent `ghcup set ghc`. In both runs the final verification gate
correctly refused to report success while sdl2 was absent. It deliberately avoids
`ghcup whereis` and `ghcup set cabal latest`, neither of which appears in the
ghcup user guide, guarding on ghcup's versioned binary paths instead.

**The Haskell is not validated** — written but never compiled, because there was
no toolchain to compile it with. Treat the first `cabal run` as part of the spike:
expect small API fixes, most likely around `themeSwitch`, the exact `styleBasic`
combinator names, and whether `border 0 transparent` is the right way to flatten
a button.

## What a result looks like

Answering the kill criteria on task `f6a9`:

1. Does the toolchain build and does the binary start fast enough to daily-drive?
2. Is text input good enough for capture? (Not exercised by this shell — needs a
   `textField` before it can be judged.)
3. Can the information density match the Tailwind layout?
4. Does a per-view test harness work — `update` as a pure function, plus
   Monomer's own widget-event test utilities?

Only #1 and #3 are answerable from the empty shell. #2 and #4 need a page.
