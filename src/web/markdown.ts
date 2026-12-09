/**
 * A card's detail, read as a small markdown: paragraphs whose lines stay lines,
 * lists, fenced code, and inside a line bold, italic, code and links to the web,
 * a mail, or a file of the repository (T327), which the companion opens, and a
 * card cited by `#ID` (T343), which leads to it on its board, and an image the
 * companion keeps, `![words](files/<hash>.png)` (T345), never one from the web. Nothing else: HTML is words, never markup. The page builds the
 * nodes itself, by `textContent`, so no string here ever reaches `innerHTML`.
 */
import type { BoardId } from "../domain/ids.ts";
import { boardLink, linkOf } from "../domain/links.ts";
import { type Block, type CitedId, type Inline, parseMarkdown } from "../domain/markdown.ts";
import { h } from "./dom.ts";
import { zoomable } from "./image-zoom.ts";

export { type Block, type CitedId, type Inline, parseInline, parseMarkdown } from "../domain/markdown.ts";

/**
 * Where a card cited by `#ID` leads: the board that holds it, or the one it was removed from,
 * with what to say of it (T402). A card the workspace never knew stays words.
 */
export interface CitedCard {
  board: BoardId;
  removed?: string;
}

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
