#!/bin/sh
# Assemble sideco.dev into _site/: the page from site/, its captures from docs/img.
set -eu
cd "$(dirname "$0")/.."
rm -rf _site
cp -R site _site
mkdir -p _site/img
cp docs/img/*-dark.png docs/img/*-dark.gif docs/img/social-preview.png _site/img/
rm -f _site/DESIGN.md
touch _site/.nojekyll
echo "built _site/"
