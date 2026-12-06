#!/usr/bin/env bun
/**
 * Write the guides of docs/ into sideco.dev/docs (T528): `bun scripts/build-docs.ts OUT`, OUT being the site's
 * folder, _site/ when scripts/build-site.sh runs it, its home page already there: the guides take its chrome.
 * Bun alone: Cloudflare Pages installs no dependency.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { chromeOf, GUIDES, guidePage, renderGuide } from "./docs-site.ts";

if (typeof Bun.markdown?.html !== "function")
  throw new Error(`the guides need Bun.markdown, which Bun ${Bun.version} lacks: build with Bun 1.4 or later`);

const out = process.argv[2] ?? "_site";
const chrome = chromeOf(readFileSync(join(out, "index.html"), "utf8"));
const images = new Set<string>();

for (const guide of GUIDES) {
  const { html, images: cited } = renderGuide(guide);
  for (const image of cited) images.add(image);
  mkdirSync(join(out, guide.url), { recursive: true });
  writeFileSync(join(out, guide.url, "index.html"), guidePage(guide, html, chrome));
}

for (const image of images) {
  mkdirSync(dirname(join(out, image)), { recursive: true });
  copyFileSync(image, join(out, image));
}
console.log(`built ${GUIDES.length} guides and ${images.size} images into ${join(out, "docs")}/`);
