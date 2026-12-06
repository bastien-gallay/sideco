#!/bin/sh
# Assemble sideco.dev into _site/, or the folder given: the page from site/,
# its captures from docs/img.
set -eu
cd "$(dirname "$0")/.."
out="${1:-_site}"
rm -rf "$out"
cp -R site "$out"
mkdir -p "$out/img"
cp docs/img/*-dark.png docs/img/*-dark.gif docs/img/social-preview.png "$out/img/"
rm -f "$out/DESIGN.md"
touch "$out/.nojekyll"
echo "built $out/"
