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
  insert: (type: string, between: Pair, at: { x: number; y: number }) => void;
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
 * way and the board is the present one; a click on it puts a step there. Returns
 * what the bar of a picked link offers for a link: the same, or nothing where it cannot be.
 */
export function mountLinkInsert(
  layer: SVGGElement,
  hooks: InsertHooks,
): (link: Pair) => (() => void) | undefined {
  let shown: SVGGElement | undefined;
  const hide = (): void => {
    shown?.remove();
    shown = undefined;
  };
  const put = (link: Pair, conn: SVGGElement): void => {
    const type = typeHere();
    const spot = spotOf(conn);
    if (!type || !spot) return;
    const ctm = layer.getScreenCTM();
    if (!ctm) return;
    const at = new DOMPoint(spot.x, spot.y).matrixTransform(ctm);
    hooks.insert(type, link, { x: at.x, y: at.y });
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
  // The "+" is its own gesture: neither a pull of the board nor a pick of its link.
  const onPlus = (event: Event): SVGGElement | null => (event.target as Element).closest("g.link-insert");
  layer.addEventListener("pointerdown", (event) => {
    if (onPlus(event)) event.stopPropagation();
  });
  layer.addEventListener("click", (event) => {
    const { src, dst } = onPlus(event)?.dataset ?? {};
    if (!src || !dst) return;
    event.stopPropagation();
    hide();
    const conn = connOf(layer, { src, dst });
    if (conn && !hooks.busy()) put({ src, dst }, conn);
  });
  return (link) => {
    const conn = connOf(layer, link);
    return conn && typeHere() ? () => put(link, conn) : undefined;
  };
}

/** "Insert a step" in the bar of a picked link: the keyboard's way to what the "+" does. */
export const insertButton = (insert: () => void): HTMLButtonElement =>
  h("button", { type: "button", class: "link-insert-button", onclick: insert }, WORDS[locale].insert);

/** The "+" itself: a small round button on the link, named for what it does. */
function plus(link: Pair, spot: { x: number; y: number }): SVGGElement {
  const g = svg("g", {
    class: "link-insert",
    "data-src": link.src,
    "data-dst": link.dst,
    role: "button",
    "aria-label": WORDS[locale].insert,
    transform: `translate(${spot.x} ${spot.y})`,
  });
  const title = svg("title", {});
  title.textContent = WORDS[locale].insert;
  const text = svg("text", { "text-anchor": "middle", "dominant-baseline": "central" });
  text.textContent = "+";
  g.append(title, svg("circle", { r: INSERT_RADIUS }), text);
  return g;
}
