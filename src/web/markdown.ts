/**
 * A card's detail, read as a small markdown: paragraphs whose lines stay lines,
 * lists, fenced code, and inside a line bold, italic, code and links to the web,
 * a mail, or a file of the repository (T327), which the companion opens, and a
 * card cited by `#ID` (T343), which leads to it on its board, and an image the
 * companion keeps, `![words](files/<hash>.png)` (T345), never one from the web. Nothing else: HTML is words, never markup. The page builds the
 * nodes itself, by `textContent`, so no string here ever reaches `innerHTML`.
 */

import { IMAGE_NAME } from "../domain/files-at.ts";
import { type BoardId, isElementId } from "../domain/ids.ts";
import { boardLink, isNoteId, linkOf } from "../domain/links.ts";
import { h } from "./dom.ts";
import { zoomable } from "./image-zoom.ts";

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "code"; text: string }
  | { kind: "strong" | "em"; children: Inline[] }
  | { kind: "link"; href: string; children: Inline[] }
  | { kind: "file"; path: string; children: Inline[] }
  /** A card, or a note (T432): N and a number, which no card's prefix starts with. */
  | { kind: "card"; id: CitedId }
  | { kind: "image"; src: string; alt: string };

export type Block =
  | { kind: "p"; lines: Inline[][] }
  | { kind: "ul"; items: Inline[][] }
  | { kind: "ol"; start: number; items: Inline[][] }
  | { kind: "pre"; text: string };

const FENCE = /^\s*```/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*(\d{1,9})[.)]\s+(.*)$/;
const LINK = /^\[([^\]\n]+)\]\(([^()\s]+)\)/;
const SAFE_HREF = /^(https?:\/\/|mailto:)/i;
/** A path of the repository, with its line: `docs/guide.md`, `src/x.ts:55`. Bare in a line, it needs a folder. */
const PATH = String.raw`[\w.-]*[\w-]\.[A-Za-z][A-Za-z0-9]{0,7}(?::\d+){0,2}`;
const BARE_FILE = new RegExp(String.raw`^(?:[\w-][\w.-]*\/)+${PATH}(?=$|[\s,;:)»!?]|\.(?:\s|$))`);
const FILE = new RegExp(String.raw`^(?:[\w-][\w.-]*\/)*${PATH}$`);
/** A link written to a path, not to the web: never up nor from the root. A path has no scheme: FILE allows no `//`. */
const relative = (href: string): boolean => !href.startsWith("/") && !href.split("/").includes("..");

export function parseMarkdown(text: string): Block[] {
  const lines = text.split("\n");
  const blocks: Block[] = [];
  /** The block lines are added to, until an empty line or a block of another kind. */
  let open: Block | undefined;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (FENCE.test(line)) {
      const code: string[] = [];
      for (i++; i < lines.length && !/^\s*```\s*$/.test(lines[i] ?? ""); i++) code.push(lines[i] ?? "");
      blocks.push({ kind: "pre", text: code.join("\n") });
      open = undefined;
      continue;
    }
    if (line.trim() === "") {
      open = undefined;
      continue;
    }
    const bullet = BULLET.exec(line);
    if (bullet) {
      if (open?.kind !== "ul") {
        open = { kind: "ul", items: [] };
        blocks.push(open);
      }
      open.items.push(parseInline(bullet[1] ?? ""));
      continue;
    }
    const numbered = NUMBERED.exec(line);
    if (numbered) {
      if (open?.kind !== "ol") {
        open = { kind: "ol", start: Number(numbered[1]), items: [] };
        blocks.push(open);
      }
      open.items.push(parseInline(numbered[2] ?? ""));
      continue;
    }
    if (open?.kind !== "p") {
      open = { kind: "p", lines: [] };
      blocks.push(open);
    }
    open.lines.push(parseInline(line));
  }
  return blocks;
}

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let i = 0;
  while (i < text.length) {
    const read = READERS.reduce<Read | undefined>((found, reader) => found ?? reader(text, i), undefined);
    if (read) {
      out.push(read.inline);
      i = read.next;
      continue;
    }
    const last = out.at(-1);
    if (last?.kind === "text") last.text += text[i];
    else out.push({ kind: "text", text: text[i] ?? "" });
    i++;
  }
  return out;
}

/** What starts at `i`, read whole, and where reading goes on; undefined when it is only words. */
type Read = { inline: Inline; next: number };

/** Code; a path in code is a file, its code kept. */
function codeAt(text: string, i: number): Read | undefined {
  const end = text[i] === "`" ? text.indexOf("`", i + 1) : -1;
  if (end <= i + 1) return undefined;
  const code = text.slice(i + 1, end);
  const inline: Inline = FILE.test(code)
    ? { kind: "file", path: code, children: [{ kind: "code", text: code }] }
    : { kind: "code", text: code };
  return { inline, next: end + 1 };
}

function emphasisAt(text: string, i: number): Read | undefined {
  const c = text[i] ?? "";
  if (c === "*" && text[i + 1] === "*") {
    const end = closing(text, "**", i + 2);
    if (end !== undefined)
      return { inline: { kind: "strong", children: parseInline(text.slice(i + 2, end)) }, next: end + 2 };
    return undefined;
  }
  if ((c !== "*" && c !== "_") || !opens(text, i)) return undefined;
  const end = closing(text, c, i + 1);
  if (end === undefined) return undefined;
  return { inline: { kind: "em", children: parseInline(text.slice(i + 1, end)) }, next: end + 1 };
}

/** A link to the web or a mail, or to a path of the repository. */
function linkAt(text: string, i: number): Read | undefined {
  const link = text[i] === "[" ? LINK.exec(text.slice(i)) : null;
  const href = link?.[2] ?? "";
  if (!link || !(SAFE_HREF.test(href) || (relative(href) && FILE.test(href)))) return undefined;
  const children = parseInline(link[1] ?? "");
  const inline: Inline = SAFE_HREF.test(href)
    ? { kind: "link", href, children }
    : { kind: "file", path: href, children };
  return { inline, next: i + link[0].length };
}

/** A path written bare, from the start of a word: never the end of an address or of another path. */
function bareFileAt(text: string, i: number): Read | undefined {
  if (wordChar(text[i - 1]) || /[/.:]/.test(text[i - 1] ?? "")) return undefined;
  const path = BARE_FILE.exec(text.slice(i))?.[0];
  return path
    ? { inline: { kind: "file", path, children: [{ kind: "text", text: path }] }, next: i + path.length }
    : undefined;
}

/** A card cited by `#ID`, never by its bare id: F42, L3 or D9 are words too. */
function cardAt(text: string, i: number): Read | undefined {
  if (text[i] !== "#" || wordChar(text[i - 1])) return undefined;
  const id = /^#([A-Z]+[0-9]+)(?![\p{L}\p{N}_])/u.exec(text.slice(i))?.[1] ?? "";
  return isElementId(id) || isNoteId(id)
    ? { inline: { kind: "card", id }, next: i + 1 + id.length }
    : undefined;
}

/** An image the companion keeps, by the name it gave: never one from the web, nor any other path. */
const IMAGE = new RegExp(String.raw`^!\[([^\]\n]*)\]\((files\/${IMAGE_NAME})\)`);
function imageAt(text: string, i: number): Read | undefined {
  const image = text[i] === "!" ? IMAGE.exec(text.slice(i)) : null;
  return image
    ? { inline: { kind: "image", src: image[2] ?? "", alt: image[1] ?? "" }, next: i + image[0].length }
    : undefined;
}

const READERS = [codeAt, emphasisAt, imageAt, linkAt, bareFileAt, cardAt];

const wordChar = (c: string | undefined): boolean => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/** A single `*` or `_` opens an emphasis when words follow it, and an `_` not from inside a word. */
function opens(text: string, at: number): boolean {
  const next = text[at + 1];
  if (next === undefined || /\s/.test(next)) return false;
  return text[at] !== "_" || !wordChar(text[at - 1]);
}

/** Where `mark` closes what opened before `from`: after words, and an `_` not into a word. */
function closing(text: string, mark: string, from: number): number | undefined {
  for (let at = text.indexOf(mark, from + 1); at !== -1; at = text.indexOf(mark, at + 1)) {
    const before = text[at - 1];
    if (before === undefined || /\s/.test(before)) continue;
    if (mark === "_" && wordChar(text[at + 1])) continue;
    // A single `*` is not the first half of a `**`.
    if (mark === "*" && text[at + 1] === "*") {
      at++;
      continue;
    }
    return at;
  }
  return undefined;
}

/**
 * Where a card cited by `#ID` leads: the board that holds it, or the one it was removed from,
 * with what to say of it (T402). A card the workspace never knew stays words.
 */
export interface CitedCard {
  board: BoardId;
  removed?: string;
}

/** The id after a `#`: a card's, or a note's. */
export type CitedId = string;

type CardBoard = (id: CitedId) => CitedCard | undefined;

/** The link of a cited card: to it, or, struck through, to the board it was removed from, saying so (T402). */
export function citedLink(id: CitedId, cited: CitedCard): Record<string, string> {
  if (cited.removed === undefined) return { href: linkOf("hash", cited.board, id), class: "card-link" };
  return {
    href: boardLink(cited.board),
    class: "card-link is-removed",
    title: cited.removed,
  };
}

/**
 * Each card cited by `#ID` on the page, its link as the board stands now: a repaint keeps the
 * words of a detail or a note when nothing in them changed, not when a card they cite was
 * removed elsewhere, or came back (T402).
 */
export function refreshCited(root: ParentNode, boardOf: CardBoard): void {
  for (const a of root.querySelectorAll<HTMLAnchorElement>("a[data-cited]")) {
    const id = a.dataset.cited ?? "";
    const cited = boardOf(id);
    const props: Record<string, string> = { "data-cited": id, ...(cited ? citedLink(id, cited) : {}) };
    const said = (pairs: [string, string | null][]): string =>
      pairs
        .map(([n, v]) => `${n}=${v}`)
        .sort()
        .join();
    if (said(a.getAttributeNames().map((n) => [n, a.getAttribute(n)])) === said(Object.entries(props)))
      continue;
    for (const name of a.getAttributeNames()) a.removeAttribute(name);
    for (const [name, value] of Object.entries(props)) a.setAttribute(name, value);
  }
}

/** The detail as the page shows it: nodes made one by one, the words always as text. */
export function markdownNodes(text: string, boardOf: CardBoard): HTMLElement[] {
  return parseMarkdown(text).map((block) => blockNode(block, boardOf));
}

function blockNode(block: Block, boardOf: CardBoard): HTMLElement {
  const inlineNode = (inline: Inline): Node | string => nodeOf(inline, boardOf);
  switch (block.kind) {
    case "p":
      return h(
        "p",
        {},
        ...block.lines.flatMap((line, n) => [...(n > 0 ? [h("br")] : []), ...line.map(inlineNode)]),
      );
    case "ul":
      return h("ul", {}, ...block.items.map((item) => h("li", {}, ...item.map(inlineNode))));
    case "ol":
      return h(
        "ol",
        block.start === 1 ? {} : { start: block.start },
        ...block.items.map((item) => h("li", {}, ...item.map(inlineNode))),
      );
    case "pre":
      return h("pre", {}, h("code", {}, block.text));
  }
}

function nodeOf(inline: Inline, boardOf: CardBoard): Node | string {
  const inlineNode = (child: Inline): Node | string => nodeOf(child, boardOf);
  switch (inline.kind) {
    case "text":
      return inline.text;
    case "code":
      return h("code", {}, inline.text);
    case "strong":
    case "em":
      return h(inline.kind, {}, ...inline.children.map(inlineNode));
    case "link":
      return h(
        "a",
        { href: inline.href, target: "_blank", rel: "noopener noreferrer" },
        ...inline.children.map(inlineNode),
      );
    case "file":
      // No address: the companion opens it (file-links.ts), the page never reaches the disk.
      return h(
        "a",
        { href: "#", class: "file-link", "data-path": inline.path },
        ...inline.children.map(inlineNode),
      );
    case "image":
      return zoomable(h("img", { src: inline.src, alt: inline.alt, class: "detail-image", loading: "lazy" }));
    case "card": {
      // An anchor even when no board holds it, words then: refreshCited makes it a link once one does.
      const cited = boardOf(inline.id);
      return h(
        "a",
        { "data-cited": inline.id, ...(cited ? citedLink(inline.id, cited) : {}) },
        `#${inline.id}`,
      );
    }
  }
}
