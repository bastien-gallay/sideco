/**
 * The "+" and "×" offered under the pointer (view.ts, story-lane-offers.ts): where the pointer is, as a place
 * to add to, what is drawn there, and what a click on one does. Taken out of board-view.ts (T700, tidy): the
 * board view tells it where the pointer is and hands it what it needs, by narrow hooks.
 */
import type { Scene, Seen, Target } from "../domain/layout/index.ts";
import { vacancy } from "../domain/layout/index.ts";
import type { Board } from "../domain/workspace.ts";
import { placeOn } from "./add-place.ts";
import { svg } from "./dom.ts";
import { GAP_SIDE, gapOffer } from "./gap-offer.ts";
import { offersAt } from "./lane-names.ts";
import { locale } from "./locale.ts";
import type { AddPlace } from "./view.ts";

/** The offers drawn on the headings: they come down with the scroll, as the headings do. */
const HEADING_OFFERS: ReadonlySet<string> = new Set(["lane", "remove-lane", "column", "remove-column"]);

export interface OfferHooks {
  board(): Board | undefined;
  /** Nothing is offered: the page is not live, or a card is being written, carried, a lane or a step moved. */
  quiet(): boolean;
  seen(): Seen;
  scene(): Scene;
  /** How far the headings came down with the scroll. */
  drop(): number;
  /** From the scene to the screen. */
  matrix(): DOMMatrix | null;
  /** Opens the editor for a new card of this kind, at this place, its box there on screen. */
  add(type: string, place: Partial<AddPlace> & { x: number; y: number }): void;
  nameLane(offer: SVGGElement): void;
  removeLane(lane: string): void;
  removeStep(col: number): void;
  insertColumn(col: number): void;
}

export class OfferLayer {
  /** Where the pointer is, as a place to add to; and what is drawn there, to repaint only on a change. */
  private pointed: Target = { kind: "none" };
  /** Where the pointer is on the scene: over the gap between two cards, the "+" there (T700). */
  private at: { x: number; y: number } | undefined;
  private offered = "";

  constructor(
    private readonly layer: SVGGElement,
    private readonly hooks: OfferHooks,
  ) {}

  /** The pointer is over this place, at this point of the scene. */
  point(target: Target, at?: { x: number; y: number }): void {
    this.pointed = target;
    this.at = at;
    this.paint();
  }

  /** The pointer is nowhere the board offers anything. */
  clear(): void {
    this.point({ kind: "none" });
  }

  /** Draws a "+" for each kind of card that can be added where the pointer is. */
  paint(): void {
    const board = this.hooks.board();
    const offers = !board || this.hooks.quiet() ? [] : this.offersOn(board);
    const drop = this.hooks.drop();
    const signature = JSON.stringify({ offers, drop });
    if (signature === this.offered) return;
    this.offered = signature;
    this.layer.replaceChildren(
      ...offers.map((offer) => {
        const g = svg("g", {
          class: offer.type === "column" ? "add-here insert-column" : "add-here",
          "data-type": offer.type,
          ...(offer.column === undefined ? {} : { "data-column": offer.column }),
          ...(offer.before === undefined ? {} : { "data-before": offer.before }),
          ...(offer.lane === undefined ? {} : { "data-lane": offer.lane }),
          ...(offer.gap ? { "data-gap": "" } : {}),
          role: "button",
          "aria-label": offer.label,
          transform: `translate(${offer.x} ${offer.y + (HEADING_OFFERS.has(offer.type) ? drop : 0)})`,
        });
        const title = svg("title", {});
        title.textContent = offer.label;
        const text = svg("text", { x: offer.w / 2, y: offer.h / 2, fill: offer.ink });
        text.textContent = offer.text;
        g.append(title, svg("rect", { width: offer.w, height: offer.h, rx: 6, fill: offer.fill }), text);
        return g;
      }),
    );
  }

  /** Between two cards, their "+" alone; elsewhere, what the place offers. */
  private offersOn(board: Board) {
    const gap = this.at && gapOffer(board, this.hooks.scene(), this.pointed, this.at, locale);
    return gap ? [gap] : offersAt(board, this.pointed, locale, this.hooks.seen(), this.hooks.scene().bands);
  }

  /** What a click on an offer does. */
  take(offer: SVGGElement): void {
    const { column, type, lane, gap } = offer.dataset;
    if (gap !== undefined) this.addBetween(offer, type ?? "");
    else if (type === "lane") this.hooks.nameLane(offer);
    else if (type === "remove-lane" && lane) this.hooks.removeLane(lane);
    else if (type === "remove-column" && column !== undefined) this.hooks.removeStep(Number(column));
    else if (column === undefined) this.addHere(type ?? "");
    else this.hooks.insertColumn(Number(column));
  }

  /** Opens the editor for a new card of this kind between two cards, before the card below, over the "+". */
  private addBetween(offer: SVGGElement, typeId: string): void {
    const at = placeOn(this.pointed, typeId);
    const r = offer.getBoundingClientRect();
    // The editor, a card wide (152 at 100 %), centred under the "+", whose width says the zoom.
    const half = (76 * r.width) / GAP_SIDE;
    if (at)
      this.hooks.add(at.type, {
        ...at,
        before: offer.dataset.before,
        x: r.left + r.width / 2 - half,
        y: r.bottom,
      });
  }

  /** Opens the editor for a new card of this kind where the pointer is: in its cell, or at the end of its lane. */
  private addHere(typeId: string): void {
    const board = this.hooks.board();
    const room = board ? vacancy(board, this.pointed, this.hooks.seen()) : undefined;
    const matrix = this.hooks.matrix();
    if (!room || !matrix || this.pointed.kind === "none") return;
    const corner = new DOMPoint(room.x, room.y).matrixTransform(matrix);
    const at = placeOn(this.pointed, typeId);
    // At the foot of its cell, where its editor opens: not before the card under the pointer.
    if (at) this.hooks.add(typeId, { ...at, before: undefined, x: corner.x, y: corner.y });
  }
}
