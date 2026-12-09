/**
 * The guides of docs/ as pages of sideco.dev/docs (T528). Pure but for reading the guides: what a guide's page says,
 * where its links lead, which images it needs. scripts/build-docs.ts writes them; Cloudflare Pages runs it through
 * scripts/build-site.sh with Bun alone, no dependency installed, so the markdown is Bun's own. The nav, the footer
 * and the icons are the home page's, taken from it as it was built: one source for the site's chrome.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { esc } from "../src/domain/render/escape.ts";

const GITHUB = "https://github.com/bastien-gallay/sideco";

/** A file of the repository on GitHub, to read (`blob`), as raw bytes (`raw`) or to edit (`edit`). */
export const onGitHub = (kind: "blob" | "raw" | "edit", file: string): string => `${GITHUB}/${kind}/main/${file}`;

export type Lang = "en" | "fr";

export type Guide = {
  /** The markdown file, from the repository's root. */
  source: string;
  /** Its name in the guides' list. */
  name: string;
  lang: Lang;
  /** Its address on the site: `/docs/`, then `fr/` for a French one, then its name, Start being the index. */
  url: string;
  /** The same guide in the other language. */
  other: string;
};

const guide = (source: string, name: string): Guide => {
  const lang: Lang = source.endsWith(".fr.md") ? "fr" : "en";
  const base = source.replace(/^docs\//, "").replace(/(\.fr)?\.md$/, "");
  const url = `/docs/${lang === "fr" ? "fr/" : ""}${base === "start" ? "" : `${base}/`}`;
  const other = lang === "fr" ? source.replace(/\.fr\.md$/, ".md") : source.replace(/\.md$/, ".fr.md");
  return { source, name, lang, url, other };
};

export const GUIDES: readonly Guide[] = [
  guide("docs/start.md", "Start"),
  guide("docs/install.md", "Install"),
  guide("docs/guide.md", "Guide"),
  guide("docs/tutorial.md", "Tutorial"),
  guide("docs/start.fr.md", "Démarrer"),
  guide("docs/install.fr.md", "Installer"),
  guide("docs/guide.fr.md", "Guide détaillé"),
  guide("docs/tutorial.fr.md", "Tutoriel"),
];

const WORDS = {
  en: {
    other: "En français",
    edit: "Edit on GitHub",
    diagram: "The diagram is drawn in the guide on GitHub",
    skip: "Skip to content",
  },
  fr: {
    other: "In English",
    edit: "Modifier sur GitHub",
    diagram: "Le schéma est dessiné dans le guide sur GitHub",
    skip: "Aller au contenu",
  },
} as const;

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const ENTITY = new RegExp(Object.keys(ENTITIES).join("|"), "g");

/** The text of some html, its tags left out and its entities read. */
const textOf = (html: string): string => html.replace(/<[^>]*>/g, "").replace(ENTITY, (entity) => ENTITIES[entity] ?? "");

/** A heading's anchor as GitHub writes it: lower case, punctuation out, accents kept, each space a dash. */
export function anchorOf(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

/** Every heading with its anchor; a second of the same name gets `-1`, a third `-2`, as on GitHub. */
export function withIds(html: string): string {
  const seen = new Map<string, number>();
  return html.replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (_, level: string, inner: string) => {
    const base = anchorOf(textOf(inner));
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return `<h${level} id="${count ? `${base}-${count}` : base}">${inner}</h${level}>`;
  });
}

/** A picture becomes its image, and `rewriteLinks` serves its dark take: the light ones wait for T623. */
export function unpicture(html: string): string {
  return html.replace(/<picture>[\s\S]*?(<img\b[^>]*>)[\s\S]*?<\/picture>/g, "$1");
}

/** A Mermaid diagram, which the site does not draw, becomes a line that leads to it drawn on GitHub. */
export function mermaidAway(html: string, of: Guide): string {
  return html.replace(
    /<pre><code class="language-mermaid">[\s\S]*?<\/code><\/pre>/g,
    `<p class="docs__away"><a href="${onGitHub("blob", of.source)}">${WORDS[of.lang].diagram}</a>.</p>`,
  );
}

const outside = (href: string): boolean => /^([a-z][a-z0-9+.-]*:|#|\/)/i.test(href);

/** Where a link of a guide leads on the site: another guide, or the file on GitHub. */
function leadTo(href: string, source: string): string {
  if (outside(href)) return href;
  const [path = "", anchor] = href.split("#");
  const file = normalize(join(dirname(source), path));
  const to = GUIDES.find((one) => one.source === file);
  const at = anchor === undefined ? "" : `#${anchor}`;
  return to ? `${to.url}${at}` : `${onGitHub("blob", file)}${at}`;
}

/** An image of docs/img in its dark take, when it has one. */
const darkTake = (file: string, has: (file: string) => boolean): string => {
  const dark = file.replace(/(?<!-dark)\.png$/, "-dark.png");
  return dark !== file && has(dark) ? dark : file;
};

/** The links and images of a guide's html, as the site serves them; the images to copy, from the repository's root. */
export function rewriteLinks(
  html: string,
  source: string,
  has: (file: string) => boolean = existsSync,
): { html: string; images: string[] } {
  const images: string[] = [];
  const out = html
    .replace(/ href="([^"]*)"/g, (_, href: string) => ` href="${leadTo(href, source)}"`)
    .replace(/ src="([^"]*)"/g, (_, src: string) => {
      if (outside(src)) return ` src="${src}"`;
      const file = darkTake(normalize(join(dirname(source), src)), has);
      if (!file.startsWith("docs/img/")) return ` src="${onGitHub("raw", file)}"`;
      images.push(file);
      return ` src="/${file}"`;
    });
  return { html: out, images };
}

/** A table scrolls in its own box when wider than the column, keeping its semantics for screen readers. */
export function scrollingTables(html: string): string {
  return html.replace(/<table>[\s\S]*?<\/table>/g, (table) => `<div class="docs__table">${table}</div>`);
}

/** A guide rendered: its html as the site serves it, and the images it needs. */
export function renderGuide(of: Guide): { html: string; images: string[] } {
  const html = scrollingTables(withIds(unpicture(Bun.markdown.html(readFileSync(of.source, "utf8")))));
  return rewriteLinks(mermaidAway(html, of), of.source);
}

/** What the docs take from the home page as built: its icon, its icons' sprite, its nav and its footer. */
export type Chrome = { icon: string; sprite: string; header: string; footer: string };

const part = (html: string, pattern: RegExp, name: string): string => {
  const found = pattern.exec(html)?.[0];
  if (!found) throw new Error(`the home page has no ${name}`);
  return found;
};

/** The home page's chrome, its links to its own sections made to lead there from another page, Docs marked current. */
export function chromeOf(home: string): Chrome {
  const away = (html: string): string => html.replace(/(<a\b[^>]*?) href="#/g, '$1 href="/#');
  return {
    icon: part(home, /<link rel="icon"[^>]*>/, "icon"),
    sprite: part(home, /<svg[^>]*class="sprite"[\s\S]*?<\/svg>/, "sprite"),
    header: away(part(home, /<header class="nav">[\s\S]*?<\/header>/, "nav")).replace(
      ' href="/docs/">',
      ' href="/docs/" aria-current="true">',
    ),
    footer: away(part(home, /<footer class="footer">[\s\S]*?<\/footer>/, "footer")),
  };
}

/** The page in each language, itself included, English by default: what a search engine needs to pair them. */
function alternates(of: Guide): string {
  const pair = GUIDES.filter((one) => one === of || one.source === of.other);
  const english = pair.find((one) => one.lang === "en");
  return [
    ...pair.map((one) => `<link rel="alternate" hreflang="${one.lang}" href="https://sideco.dev${one.url}">`),
    english ? `<link rel="alternate" hreflang="x-default" href="https://sideco.dev${english.url}">` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** A guide's whole page: the home page's chrome round the guide, with the guides of its language beside it. */
export function guidePage(of: Guide, body: string, chrome: Chrome): string {
  const w = WORDS[of.lang];
  // The chrome is in English: a French page says so, for a screen reader to read it in English.
  const english = (html: string): string =>
    of.lang === "en" ? html : html.replace(/^<(header|footer)\b/, '<$1 lang="en"');
  const title = textOf(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(body)?.[1] ?? of.name);
  const other = GUIDES.find((one) => one.source === of.other);
  const list = GUIDES.filter((one) => one.lang === of.lang)
    .map((one) => {
      const current = one === of ? ' aria-current="page"' : "";
      return `<li><a href="${one.url}"${current}>${esc(one.name)}</a></li>`;
    })
    .join("\n      ");
  const lang = other
    ? `<p class="docs__lang"><a href="${other.url}" hreflang="${other.lang}" lang="${other.lang}">${w.other}</a></p>`
    : "";
  return `<!DOCTYPE html>
<html lang="${of.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Sideco docs</title>
<meta name="color-scheme" content="dark light">
<meta name="theme-color" content="#0b0c0e" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#f7f8fa" media="(prefers-color-scheme: light)">
<link rel="canonical" href="https://sideco.dev${of.url}">
${alternates(of)}
${chrome.icon}
<link rel="stylesheet" href="/style.css">
<link rel="stylesheet" href="/docs.css">
</head>
<body>
${chrome.sprite}

<a class="skip" href="#main">${w.skip}</a>

${english(chrome.header)}

<div class="wrap docs">
  <nav class="docs__side" aria-label="Guides">
    <p class="docs__label">Guides</p>
    <ul>
      ${list}
    </ul>
    ${lang}
  </nav>
  <main id="main" class="docs__body">
${body}
    <p class="docs__edit"><a href="${onGitHub("edit", of.source)}">${w.edit}</a></p>
  </main>
</div>

${english(chrome.footer)}
</body>
</html>
`;
}
