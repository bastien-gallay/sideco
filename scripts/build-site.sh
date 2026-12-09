#!/bin/sh
# Assemble sideco.dev into _site/, or the folder given: the page from site/,
# its version from package.json, the README's captures it shows from docs/img, the
# guides of docs/ under /docs. Cloudflare Pages
# runs it on every push to main and serves _site/.
set -eu
cd "$(dirname "$0")/.."
out="${1:-_site}"
rm -rf "$out"
cp -R site "$out"
mkdir -p "$out/img"
cp docs/img/sideco-marks.png docs/img/sideco-marks-dark.png docs/img/social-preview.png "$out/img/"
rm -f "$out/DESIGN.md"
version=$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' package.json)
[ -n "$version" ] || { echo "no version in package.json" >&2; exit 1; }
sed "s/__VERSION__/$version/g" site/index.html >"$out/index.html"
bun scripts/build-docs.ts "$out"
# Pages keeps a style or a script 4 h and a page not at all: each page names them by
# their content, so a deploy reaches the next visit.
for f in style.css docs.css main.js; do
  v=$( (sha256sum "$out/$f" 2>/dev/null || shasum -a 256 "$out/$f") | cut -c1-10)
  find "$out" -name '*.html' -exec sed -i.bak "s#\(\"/\{0,1\}${f%.*}\.${f##*.}\)\"#\1?v=$v\"#g" {} +
done
find "$out" -name '*.html.bak' -delete
touch "$out/.nojekyll"
echo "built $out/"
