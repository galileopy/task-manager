#!/usr/bin/env sh
# Refresh the formula's url + sha256 from the npm registry for the version in
# package.json, then copy it into a local checkout of the tap and commit there.
#
#   packaging/homebrew/update.sh [path-to-homebrew-tap-checkout]
#
# Run after the release workflow has published the version to npm.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
tap=${1:-"$root/../homebrew-tap"}
version=$(node -p "require('$root/package.json').version")
url="https://registry.npmjs.org/@galileopy/task-manager/-/task-manager-$version.tgz"
sha=$(curl -sSfL "$url" | shasum -a 256 | cut -d' ' -f1)
formula="$here/task-manager.rb"
sed -i.bak -e "s#^  url \".*\"#  url \"$url\"#" -e "s#^  sha256 \".*\"#  sha256 \"$sha\"#" "$formula"
rm -f "$formula.bak"
echo "formula → $version ($sha)"
if [ -d "$tap/.git" ]; then
  mkdir -p "$tap/Formula"
  cp "$formula" "$tap/Formula/task-manager.rb"
  git -C "$tap" add Formula/task-manager.rb
  git -C "$tap" commit -m "task-manager $version"
  echo "committed in $tap — push it: git -C \"$tap\" push"
else
  echo "no tap checkout at $tap — copy $formula to <tap>/Formula/task-manager.rb"
fi
