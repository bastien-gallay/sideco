/**
 * A step put on a link of a flow from the page (S526, T684): a "+" in the middle
 * of the link under the pointer, and "Insert a step" in the bar of a link picked,
 * open the editor of a new card; its name sends an add `between` the link's two
 * ends, which cuts the link through it, in one gesture that one Undo takes back.
 * board-view.ts opens the editor; this module says where, and when the "+" shows.
 * Its words live here, in each language, as messages.ts is at its ceiling.
 */
import { findFormat } from "../domain/formats.ts";
import type { Locale } from "../domain/i18n.ts";
import { INSERT_RADIUS, insertSpot } from "../domain/layout/connector-labels.ts";
import type { Pair } from "../domain/model.ts";
import type { Board } from "../domain/workspace.ts";
import { h, svg } from "./dom.ts";
import { connOf } from "./drawn-link.ts";
import { locale } from "./locale.ts";
import { currentBoard, isLive } from "./store.ts";

const WORDS: Record<Locale, { insert: string }> = {
  en: { insert: "Insert a step" },
  fr: { insert: "Insérer une étape" },
};

/** Whether a step may be put on a link of this board: on a flow, for now (T693 for the others). */
export const insertable = (board: Board): boolean => board.format === "flow";

/** What the board tells the "+": whether a gesture is under way, and how a step is put on a link. */
export interface InsertHooks {
  busy: () => boolean;
  /** `at`: the editor's corner on screen; `back`, the card the keyboard goes back to when the step is given up. */
  insert: (type: string, between: Pair, at: { x: number; y: number; back?: string }) => void;
}

/** The spot of a link drawn in the layer, in its frame. */
function spotOf(conn: SVGGElement): { x: number; y: number } | undefined {
  const path = conn.querySelector("path:not(.conn-hit)");
  const name = conn.querySelector<SVGTextElement>("text.conn-label");
  const box = name?.getBBox();
  return path
    ? insertSpot(path.getAttribute("d") ?? "", box && { x: box.x, y: box.y, w: box.width, h: box.height })
    : undefined;
}

/** The type of a step put on a link of the board on screen, when one may be: its workshop's first. */
function typeHere(): string | undefined {
  const board = currentBoard();
  return board && insertable(board) && isLive() ? findFormat(board.format)?.types[0]?.id : undefined;
}

/**
 * Shows a "+" on the link under the pointer of a flow, while nothing else is under
 * way and the board is the present one; a click on it puts a step there. What the bar
 * of a picked link and the Links of the Detail tab offer is then `insertOffer`'s.
 */
export function mountLinkInsert(layer: SVGGElement, hooks: InsertHooks): void {
  let shown: SVGGElement | undefined;
  const hide = (): void => {
    shown?.remove();
    shown = undefined;
  };
  /** The step's editor where the "+" of the link is, as drawn now, kept within the board's visible part. */
  const put = (link: Pair, back?: string): void => {
    const conn = connOf(layer, link);
    const type = typeHere();
    const spot = conn && spotOf(conn);
    const ctm = layer.getScreenCTM();
    if (!type || !spot || !ctm || hooks.busy()) return;
    const at = new DOMPoint(spot.x, spot.y).matrixTransform(ctm);
    const seen = layer.closest(".canvas-scroll")?.getBoundingClientRect();
    const within = (v: number, lo = -Infinity, hi = Infinity): number => Math.min(Math.max(v, lo), hi);
    // The editor's corner, half a new card's size (152 by 88, at the board's zoom) up and left of the "+".
    hooks.insert(type, link, {
      back,
      x: within(at.x, seen && seen.left + 80, seen && seen.right - 80) - 76 * ctm.a,
      y: within(at.y, seen && seen.top + 50, seen && seen.bottom - 50) - 44 * ctm.a,
    });
  };
  layer.addEventListener("pointerover", (event) => {
    const target = event.target as Element;
    if (target.closest("g.link-insert")) return;
    const conn = target.closest<SVGGElement>("g.conn");
    const { src, dst } = conn?.dataset ?? {};
    if (!conn || !src || !dst || src === dst || hooks.busy() || !typeHere()) return hide();
    if (shown?.dataset.src === src && shown.dataset.dst === dst && shown.isConnected) return;
    hide();
    const spot = spotOf(conn);
    if (!spot) return;
    shown = layer.appendChild(plus({ src, dst }, spot));
  });
  layer.addEventListener("pointerleave", hide);
  listenToPlus(layer, hide, put);
  // The link drawn is looked for at the click: a panel may be painted before the board it shows.
  offered = (link, back) => (link.src !== link.dst && typeHere() ? () => put(link, back) : undefined);
}

/**
 * What the board mounted offers for a link (one board a page): read as it is asked, on the board shown now,
 * so that no other board's, nor the past's, is offered. The Links of a card's Detail tab offer it too (T694).
 */
let offered: (link: Pair, back?: string) => (() => void) | undefined = () => undefined;
export const insertOffer = (link: Pair, back?: string): (() => void) | undefined => offered(link, back);

/** What the gesture says, in the reader's language. */
export const insertWords = (): string => WORDS[locale].insert;

/** What the "+" answers: its click, once for a double click; any other press or key puts it away. */
function listenToPlus(layer: SVGGElement, hide: () => void, put: (link: Pair) => void): void {
  // Any other gesture puts it away: a press elsewhere, a key.
  const onPlus = (event: Event): SVGGElement | null =>
    (event.target as Element | null)?.closest?.("g.link-insert") ?? null;
  layer.ownerDocument.addEventListener("keydown", hide);
  layer.ownerDocument.addEventListener(
    "pointerdown",
    (event) => {
      if (!onPlus(event)) hide();
    },
    true,
  );
  // The "+" is its own gesture, not a pull of the board; its click goes on, and puts away the link picked.
  layer.addEventListener("pointerdown", (event) => {
    if (onPlus(event)) event.stopPropagation();
  });
  layer.addEventListener("click", (event) => {
    const { src, dst } = onPlus(event)?.dataset ?? {};
    // A double click puts one step, and names no link: its second click is the first's.
    if (src && dst && event.detail <= 1) put({ src, dst });
  });
  layer.addEventListener("dblclick", (event) => {
    if (onPlus(event)) event.stopPropagation();
  });
}

/** "Insert a step" in the bar of a picked link: the keyboard's way to what the "+" does. */
export const insertButton = (insert: () => void): HTMLButtonElement =>
  h("button", { type: "button", class: "link-insert-button", onclick: insert }, insertWords());

/** The "+" itself: a small round button on the link, named for what it does. */
function plus(link: Pair, spot: { x: number; y: number }): SVGGElement {
  const g = svg("g", {
    class: "link-insert",
    "data-src": link.src,
    "data-dst": link.dst,
    role: "button",
    "aria-label": insertWords(),
    transform: `translate(${spot.x} ${spot.y})`,
  });
  const title = svg("title", {});
  title.textContent = insertWords();
  const text = svg("text", { "text-anchor": "middle", "dominant-baseline": "central" });
  text.textContent = "+";
  g.append(title, svg("circle", { r: INSERT_RADIUS }), text);
  return g;
}
