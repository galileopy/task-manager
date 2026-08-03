#!/usr/bin/env bash
#
# One-time toolchain for the Monomer spike, macOS. Idempotent — safe to re-run.
#
# Why these versions: Monomer's own setup docs name no GHC version, and its
# bounds (base >=4.11 && <5) rule nothing out, so monomer itself is not the
# constraint — its transitive tree is (nanovg, the sdl2 bindings). Stackage
# LTS 22.44 builds monomer 1.6.0.1 against GHC 9.6.7 as one set, which is the
# only combination with evidence behind it. cabal.project pins the monomer half.
#
# Why only sdl2 + glew: those are the two C libraries upstream names. pkg-config
# is listed as "may be needed" and on current Homebrew arrives via the pkgconf
# formula, so it is probed rather than installed blind.
#
# Cost: ~4-6 GB and 20-40 minutes, GHC dominating.
#
# Written for bash 3.2, which is what macOS still ships as /bin/bash (verified
# 3.2.57 here) — hence the string-accumulator below instead of an array. On 3.2,
# expanding an empty array as "${arr[@]}" under `set -u` is an unbound-variable
# error; bash 5 expands it to nothing. `${#arr[@]}` is fine on both.

set -euo pipefail

GHC_VERSION=9.6.7

die() { printf 'error: %s\n' "$*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

# --- 1. C libraries ---------------------------------------------------------

have brew || die "Homebrew not found — install it from https://brew.sh first."

have pkg-config || brew install pkgconf

needed=""
pkg-config --exists sdl2 2>/dev/null || needed="$needed sdl2"
pkg-config --exists glew 2>/dev/null || needed="$needed glew"

if [ -n "$needed" ]; then
  echo "==> installing C libraries:$needed"
  # Intentionally unquoted: $needed is a word list.
  # shellcheck disable=SC2086
  brew install $needed
else
  echo "==> sdl2 and glew already visible to pkg-config"
fi

# --- 2. GHC + cabal via ghcup -----------------------------------------------

GHCUP_PREFIX="${GHCUP_INSTALL_BASE_PREFIX:-$HOME}/.ghcup"
GHCUP_ENV="$GHCUP_PREFIX/env"

# Guarded on the binary rather than `have ghcup`, because on a re-run from a
# shell that has not sourced ghcup's env yet, ghcup is installed but not on PATH
# — a PATH check would re-run the bootstrap for nothing.
if [ ! -x "$GHCUP_PREFIX/bin/ghcup" ]; then
  echo "==> installing ghcup"
  # ADJUST_BASHRC is named for bash but ghcup edits whichever shell rc it
  # detects, zsh included.
  # MINIMAL=1 matters: without it the non-interactive bootstrap also installs
  # whatever GHC it currently recommends (9.10.3 as of this writing, ~216 MB),
  # which this script then supersedes with the pinned 9.6.7 — a wasted download
  # and a second GHC left on disk. Minimal installs ghcup alone and lets the
  # explicit steps below choose the versions.
  curl --proto '=https' --tlsv1.2 -sSf https://get-ghcup.haskell.org \
    | BOOTSTRAP_HASKELL_NONINTERACTIVE=1 \
      BOOTSTRAP_HASKELL_MINIMAL=1 \
      BOOTSTRAP_HASKELL_INSTALL_STACK=0 \
      BOOTSTRAP_HASKELL_ADJUST_BASHRC=1 \
      sh
fi

[ -f "$GHCUP_ENV" ] || die "no ghcup env at $GHCUP_ENV — the install did not complete"
# shellcheck disable=SC1090
. "$GHCUP_ENV"

# `ghcup install` can exit non-zero purely to report "already installed", which
# `set -e` would treat as fatal, so both installs are guarded. The guard checks
# ghcup's versioned binary rather than `ghcup whereis`: `whereis` does not appear
# in the ghcup user guide, and this script avoids undocumented subcommands.
if [ ! -x "$GHCUP_PREFIX/bin/ghc-$GHC_VERSION" ]; then
  echo "==> installing GHC $GHC_VERSION"
  ghcup install ghc "$GHC_VERSION"
fi
ghcup set ghc "$GHC_VERSION"

# No `ghcup set cabal` follows: ghcup sets a tool on first install, and the
# `latest` tag is documented for install and for `set ghc`, but not for
# `set cabal`.
if [ ! -x "$GHCUP_PREFIX/bin/cabal" ]; then
  echo "==> installing cabal"
  ghcup install cabal latest
fi

# --- 3. verify --------------------------------------------------------------

echo "==> verifying"
pkg-config --exists sdl2 || die "sdl2 still not visible to pkg-config"
pkg-config --exists glew || die "glew still not visible to pkg-config"
have ghc || die "ghc not on PATH after install"
have cabal || die "cabal not on PATH after install"

printf '    sdl2   %s\n' "$(pkg-config --modversion sdl2)"
printf '    glew   %s\n' "$(pkg-config --modversion glew)"
printf '    ghc    %s\n' "$(ghc --numeric-version)"
printf '    cabal  %s\n' "$(cabal --numeric-version)"

cat <<'EOF'

Toolchain ready. Build and run the shell with:

  . ~/.ghcup/env
  cd workspace/app-hs
  cabal update
  cabal run tasks-shell

First build compiles the whole monomer tree — another 20-30 minutes, then it is
incremental.
EOF
