/**
 * The guides of docs/ as pages of sideco.dev/docs (T528): their links lead to each other on the site, or to the
 * repository on GitHub; their headings keep the anchors GitHub gives them, which the guides cite; their nav and
 * footer are the home page's.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import {
  anchorOf,
  chromeOf,
  GUIDES,
  guidePage,
  mermaidAway,
  onGitHub,
  renderGuide,
  rewriteLinks,
  scrollingTables,
  withIds,
} from "../../scripts/docs-site.ts";

const start = GUIDES[0];
if (!start) throw new Error("no guide");
const rendered = new Map(GUIDES.map((guide) => [guide.url, renderGuide(guide)]));
const home = readFileSync("site/index.html", "utf8");

describe("the guides on the site", () => {
  test("each guide is a file of docs/, at an address of its language, beside its counterpart", () => {
    expect(GUIDES.map((guide) => guide.url)).toEqual([
      "/docs/",
      "/docs/install/",
      "/docs/guide/",
      "/docs/tutorial/",
      "/docs/fr/",
      "/docs/fr/install/",
      "/docs/fr/guide/",
      "/docs/fr/tutorial/",
    ]);
    for (const guide of GUIDES) {
      expect(existsSync(guide.source)).toBe(true);
      expect(existsSync(guide.other)).toBe(true);
    }
  });

  test("a heading's anchor is the one GitHub gives it, accents kept", () => {
    expect(anchorOf("With Claude Code's sandbox")).toBe("with-claude-codes-sandbox");
    expect(anchorOf("Tasks, frames and piles")).toBe("tasks-frames-and-piles");
    expect(anchorOf("Avec le bac à sable de Claude Code")).toBe("avec-le-bac-à-sable-de-claude-code");
    expect(anchorOf("Sideco · guide")).toBe("sideco--guide");
  });

  test("headings get their anchors, a second of the same name numbered", () => {
    expect(withIds("<h2>Install</h2><h3>The <code>sideco</code> command</h3><h2>Install</h2>")).toBe(
      '<h2 id="install">Install</h2><h3 id="the-sideco-command">The <code>sideco</code> command</h3><h2 id="install-1">Install</h2>',
    );
  });

  test("a link to a guide leads to its page, its anchor kept", () => {
    const { html } = rewriteLinks(
      '<a href="guide.md#workshops">w</a> <a href="install.fr.md">i</a>',
      "docs/start.md",
    );
    expect(html).toBe('<a href="/docs/guide/#workshops">w</a> <a href="/docs/fr/install/">i</a>');
  });

  test("a link to another file of the repository goes to GitHub; the web and anchors stay", () => {
    const { html } = rewriteLinks(
      '<a href="../README.md#on-your-machine">r</a> <a href="coding-standards.md">c</a> <a href="https://bun.sh">b</a> <a href="#contents">t</a>',
      "docs/guide.md",
    );
    expect(html).toBe(
      `<a href="${onGitHub("blob", "README.md")}#on-your-machine">r</a> <a href="${onGitHub("blob", "docs/coding-standards.md")}">c</a> <a href="https://bun.sh">b</a> <a href="#contents">t</a>`,
    );
  });

  test("an image of docs/img is served from /docs/img, a picture with its dark source, all named to be copied (T623)", () => {
    const picture = `<picture>
  <source srcset="img/a-dark.png" media="(prefers-color-scheme: dark)">
  <img alt="a" src="img/a.png">
</picture> <img src="img/b.png">`;
    const { html, images } = rewriteLinks(picture, "docs/guide.fr.md");
    expect(html).toBe(`<picture>
  <source srcset="/docs/img/a-dark.png" media="(prefers-color-scheme: dark)">
  <img alt="a" src="/docs/img/a.png">
</picture> <img src="/docs/img/b.png">`);
    expect(images).toEqual(["docs/img/a.png", "docs/img/b.png", "docs/img/a-dark.png"]);
  });

  test("a srcset of several images, with their sizes, has each path served (T623)", () => {
    const { html, images } = rewriteLinks('<source srcset="img/a.png 1x, img/a@2x.png 2x">', "docs/guide.md");
    expect(html).toBe('<source srcset="/docs/img/a.png 1x, /docs/img/a@2x.png 2x">');
    expect(images).toEqual(["docs/img/a.png", "docs/img/a@2x.png"]);
  });

  test("a Mermaid diagram leads to the guide on GitHub, where it is drawn", () => {
    expect(mermaidAway('<pre><code class="language-mermaid">graph LR\n  A --> B\n</code></pre>', start)).toBe(
      `<p class="docs__away"><a href="${onGitHub("blob", "docs/start.md")}">The diagram is drawn in the guide on GitHub</a>.</p>`,
    );
  });

  test("every anchor a guide cites, on its page or another guide's, is a heading there", () => {
    const ids = new Map(
      [...rendered].map(([url, { html }]) => [
        url,
        new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])),
      ]),
    );
    const missing: string[] = [];
    let cited = 0;
    for (const [url, { html }] of rendered)
      for (const [, page = url, anchor = ""] of html.matchAll(/href="(\/docs\/[^"#]*)?#([^"]+)"/g)) {
        cited++;
        if (!ids.get(page)?.has(decodeURIComponent(anchor))) missing.push(`${url} → ${page}#${anchor}`);
      }
    expect(cited).toBeGreaterThan(10);
    expect(missing).toEqual([]);
  });

  test("every image a guide shows is in the repository", () => {
    for (const { images } of rendered.values())
      for (const image of images) expect(existsSync(image)).toBe(true);
  });

  test("the docs take the home page's icon, sprite, nav and footer, its section links leading home", () => {
    const chrome = chromeOf(home);
    expect(chrome.header).toContain('href="/#workshops"');
    expect(chrome.header).toContain('href="/docs/" aria-current="true"');
    expect(chrome.header).not.toContain('<a class="brand" href="#');
    expect(chrome.header).toContain('<use href="#i-mark"/>');
    expect(chrome.footer).toContain('class="footer"');
    expect(chrome.sprite).toContain('id="i-mark"');
    expect(chrome.icon).toStartWith('<link rel="icon"');
  });

  test("a page has the site's stylesheets, its chrome, the guides of its language and the other language", () => {
    const page = guidePage(start, "<h1>Start with Sideco</h1><p>Hi</p>", chromeOf(home));
    expect(page).toContain('<html lang="en">');
    expect(page).toContain("<title>Start with Sideco · Sideco docs</title>");
    expect(page).toContain('href="/style.css"');
    expect(page).toContain('href="/docs.css"');
    expect(page).toContain('<a href="/docs/" aria-current="page">Start</a>');
    expect(page).toContain('href="/docs/fr/"');
    expect(page).not.toContain(">Démarrer</a>");
    expect(page).toContain('hreflang="en" href="https://sideco.dev/docs/"');
    expect(page).toContain('hreflang="fr" href="https://sideco.dev/docs/fr/"');
    expect(page).toContain('hreflang="x-default" href="https://sideco.dev/docs/"');
  });

  test("a French page keeps its chrome in English, for a screen reader to read it so", () => {
    const french = GUIDES.find((guide) => guide.lang === "fr");
    if (!french) throw new Error("no French guide");
    const page = guidePage(french, "<h1>Démarrer</h1>", chromeOf(home));
    expect(page).toContain('<header lang="en" class="nav">');
    expect(page).toContain('<footer lang="en" class="footer">');
    expect(page).toContain("Aller au contenu");
  });

  test("a table is wrapped in a box that scrolls, the table itself left a table", () => {
    expect(scrollingTables("<p>a</p><table><tr><td>1</td></tr></table>")).toBe(
      '<p>a</p><div class="docs__table"><table><tr><td>1</td></tr></table></div>',
    );
  });
});
