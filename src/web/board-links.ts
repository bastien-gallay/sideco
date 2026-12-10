/**
 * The links between cards on screen: drawn with a wide band that catches the
 * pointer, picked by a click, offered Name and Remove where they were
 * clicked, and named in place. board-view.ts keeps which link is picked;
 * this module says what a gesture on a link shows.
 */
import type { Scene } from "../domain/layout/index.ts";
import { connectorMarkup } from "../domain/render/svg.ts";
import type { Board } from "../domain/workspace.ts";
import { h, svg } from "./dom.ts";
import { insertButton } from "./link-insert.ts";
import { kindButton, undirectedBetween } from "./link-kind.ts";
import { linkNoteButtons } from "./link-note-bar.ts";
import { reverseButton } from "./link-reverse.ts";
import { t } from "./locale.ts";
import { type Ends, type Lit, lightAt, linkKey } from "./spotlight.ts";
import { currentBoard, send } from "./store.ts";
import { placeNear } from "./tools-place.ts";

/** A link the human clicked, and where in the board's frame: its toolbar opens there. */
export interface PickedLink {
  src: string;
  dst: string;
  x: number;
  y: number;
}

/** What each layer of links was last drawn from. */
const drawn = new WeakMap<SVGGElement, string>();

/** Draws the links, each under a wide transparent twin of its line: a thin line is hard to hit. */
export function drawLinks(layer: SVGGElement, scene: Scene): void {
  const markup = scene.connectors.map(connectorMarkup).join("");
  // Unchanged, the links keep their nodes: Chrome gives no click to a node taken away
  // between the press and the release, so a link redrawn under the pointer could not be picked.
  if (drawn.get(layer) === markup) return;
  drawn.set(layer, markup);
  layer.innerHTML = markup;
  for (const conn of layer.querySelectorAll<SVGGElement>(".conn")) {
    const path = conn.querySelector("path");
    if (path) conn.prepend(svg("path", { class: "conn-hit", d: path.getAttribute("d") ?? "" }));
  }
}

/** The link under a click, if any, and where the click fell in the board's frame. */
export function linkAt(
  target: Element | null | undefined,
  at: { clientX: number; clientY: number },
  frame: DOMRect,
): PickedLink | undefined {
  const { src, dst } = target?.closest<SVGGElement>("g.conn")?.dataset ?? {};
  return src && dst ? { src, dst, x: at.clientX - frame.left, y: at.clientY - frame.top } : undefined;
}

/** A link removed meanwhile is no longer picked. */
export const stillLinked = (board: Board, link: PickedLink): boolean =>
  board.edges.some((e) => e.src === link.src && e.dst === link.dst);

/** The toolbar of a picked link, beside where it was clicked: what it joins, Name, Insert a step, Reverse, Remove. */
export function showLinkTools(
  tools: HTMLElement,
  board: string,
  link: PickedLink,
  act: { name: () => void; dropped: () => void; note: () => void; notes: () => void; insert?: () => void },
): void {
  const remove = (): void => {
    act.dropped();
    void send({ kind: "unlink", board, src: link.src, dst: link.dst });
  };
  const edge = currentBoard()?.edges.find((e) => e.src === link.src && e.dst === link.dst);
  const kind = { ...link, label: edge?.label, undirected: edge?.undirected === true };
  tools.replaceChildren(
    h(
      "span",
      { class: "tools-label" },
      kind.undirected ? undirectedBetween(kind) : t.linkBetween(link.src, link.dst),
    ),
    h("button", { type: "button", onclick: act.name }, t.nameLink),
    ...(act.insert ? [insertButton(act.insert)] : []),
    reverseButton(link, {}, act.dropped),
    kindButton(kind, {}, act.dropped),
    ...linkNoteButtons(link, { write: act.note, show: act.notes }),
    h("button", { type: "button", class: "danger", onclick: remove }, t.removeLink),
  );
  tools.hidden = false;
  // Beside where the link was picked, on a side that hides no card: as a card's bar goes (T265).
  const frame = (tools.offsetParent ?? tools).getBoundingClientRect();
  const cards = [...(tools.offsetParent ?? tools).querySelectorAll("g.card")].map((g) => {
    const r = g.getBoundingClientRect();
    return {
      left: r.left - frame.left,
      top: r.top - frame.top,
      right: r.right - frame.left,
      bottom: r.bottom - frame.top,
    };
  });
  const at = placeNear(link, cards, { w: tools.offsetWidth, h: tools.offsetHeight }, frame);
  tools.style.left = `${at.left}px`;
  tools.style.top = `${at.top}px`;
}

/** Where a link's name is edited: over its name when it has one, else where it was clicked. */
export function nameSpot(
  layer: SVGGElement,
  frame: DOMRect,
  link: { src: string; dst: string },
  picked: PickedLink | undefined,
): DOMRect {
  const conn = [...layer.querySelectorAll<SVGGElement>("g.conn")].find(
    (g) => g.dataset.src === link.src && g.dataset.dst === link.dst,
  );
  const named = conn?.querySelector("text.conn-label")?.getBoundingClientRect();
  const at = named ?? new DOMRect(frame.left + (picked?.x ?? 0), frame.top + (picked?.y ?? 0), 0, 0);
  return new DOMRect(at.left - 6, at.top - 8, 180, 36);
}

/** Lights what the spotlight holds and lets the rest of the board recede; with no light, nothing recedes. */
function paintLight(
  root: SVGSVGElement,
  layer: SVGGElement,
  cards: Iterable<[string, { g: SVGGElement }]>,
  lit: Lit | undefined,
): void {
  root.classList.toggle("is-spotlit", lit !== undefined);
  for (const g of layer.querySelectorAll<SVGGElement>("g.conn")) {
    const { src = "", dst = "" } = g.dataset;
    g.classList.toggle("is-lit", lit?.links.has(linkKey(src, dst)) ?? false);
    // A link from a card to itself is a sequence's lifeline (T585): it stays with its participant, unlit.
    g.classList.toggle("is-near", src === dst && (lit?.cards.has(src) ?? false));
  }
  for (const [id, node] of cards) node.g.classList.toggle("is-lit", lit?.cards.has(id) ?? false);
}

/** How long the pointer rests on a card before its light comes (T611): a pointer passing by lights nothing. */
const REST_MS = 300;

/**
 * The spotlight of a board (S325): follows the pointer from card to card once it
 * rests there (T611), and gives back what repaints it when the link picked or the
 * card chosen changes. `at` says what may own it now: no links while nothing may,
 * the board stays lit.
 */
export function watchLight(
  root: SVGSVGElement,
  layer: SVGGElement,
  cards: ReadonlyMap<string, { g: SVGGElement }>,
  at: () => { edges: readonly Ends[]; picked: Ends | undefined; chosen: string | undefined },
): () => void {
  let hovered: string | undefined;
  let aimed: string | undefined;
  let resting: ReturnType<typeof setTimeout> | undefined;
  const paint = (): void => {
    const now = at();
    paintLight(root, layer, cards, lightAt(now.edges, { hovered, picked: now.picked, chosen: now.chosen }));
  };
  // The light changes hands once the pointer rests: passing over a card, or back to the one lit, changes nothing.
  const aim = (id: string | undefined): void => {
    if (id === aimed) return;
    aimed = id;
    clearTimeout(resting);
    if (id === hovered) return;
    resting = setTimeout(() => {
      hovered = id;
      paint();
    }, REST_MS);
  };
  root.addEventListener("pointerover", (event) =>
    aim((event.target as Element | null)?.closest?.<SVGGElement>("g.card")?.dataset.id),
  );
  root.addEventListener("pointerleave", () => aim(undefined));
  return paint;
}
