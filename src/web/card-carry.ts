/**
 * A card carried by the pointer: taken on a press, lifted once it moved a few pixels, drawn under
 * the pointer while the board shows where it would land, and let go where the pointer let it go.
 * Not moved, it is chosen instead.
 */
import { carried, type Spot } from "../domain/frame-drop.ts";
import { locate, type Scene, type Target } from "../domain/layout/index.ts";
import type { Board } from "../domain/workspace.ts";
import { sendDrop } from "./card-drop.ts";
import { showDrop } from "./drop-hint.ts";
import { seen } from "./lane-fold.ts";
import { changed, isLive, state } from "./store.ts";

/** How far the pointer goes before a press becomes a carry: a click stays a click. */
export const DRAG_THRESHOLD = 4;

/** What a carry needs of the board's view. */
export interface CarryHooks {
  root: SVGSVGElement;
  /** Where the card would land: a cell, or a line between two cards. */
  drop: { hint: SVGRectElement; line: SVGRectElement };
  toScene(event: { clientX: number; clientY: number }): { x: number; y: number };
  scene(): Scene;
  board(): Board | undefined;
  span(): number | undefined;
  node(id: string): SVGGElement | undefined;
  /** The card left its place: the board puts away what it offers. */
  lifted(): void;
  /** Pressed and let go without moving: a click, which chooses it. */
  choose(id: string): void;
  /** Let go after a carry: the click that follows is not a choice. */
  dropped(): void;
  /** Hides the hint of where the card would land, and lets the pointer go. */
  letGo(event: PointerEvent): void;
}

interface Carry {
  /** Where the pointer pressed. */
  start: { x: number; y: number };
  /** The card pressed, then a frame's cards with it (T492), each from where it was drawn. */
  hand: readonly [Spot, ...Spot[]];
  moving: boolean;
  target: Target;
}

/** A card pressed, then lifted once moved; let go where the pointer let it go. */
export class CardCarry {
  private drag: Carry | undefined;

  constructor(private readonly hooks: CarryHooks) {}

  /** A card is pressed, lifted or not. */
  held(): boolean {
    return this.drag !== undefined;
  }

  /** A card is lifted and goes with the pointer. */
  moving(): boolean {
    return this.drag?.moving === true;
  }

  /** The card is in the hand: what arrives meanwhile leaves it there. */
  holds(id: string): boolean {
    return this.drag?.moving === true && this.drag.hand.some((c) => c.id === id);
  }

  /** A card pressed: held, not yet lifted. */
  grab(id: string, event: PointerEvent): void {
    const [scene, board] = [this.hooks.scene(), this.hooks.board()];
    const card = scene.cards.find((c) => c.id === id);
    if (!card || !board) return;
    this.drag = {
      start: this.hooks.toScene(event),
      hand: [{ id, x: card.x, y: card.y }, ...carried(board, scene, id)],
      moving: false,
      target: { kind: "none" },
    };
    this.hooks.root.setPointerCapture(event.pointerId);
  }

  move(event: PointerEvent): void {
    const [hooks, drag, board] = [this.hooks, this.drag, this.hooks.board()];
    if (!drag || !board) return;
    const at = hooks.toScene(event);
    const [dx, dy] = [at.x - drag.start.x, at.y - drag.start.y];
    if (!drag.moving && isLive() && !state.linking && Math.hypot(dx, dy) > DRAG_THRESHOLD) {
      drag.moving = true;
      hooks.lifted();
      for (const c of drag.hand) hooks.node(c.id)?.classList.add("is-dragging");
    }
    if (!drag.moving) return;
    // A frame's cards go with it as it goes: it has no place but theirs.
    for (const c of drag.hand) {
      const g = hooks.node(c.id);
      if (g) g.style.transform = `translate(${c.x + dx}px, ${c.y + dy}px)`;
    }
    const id = drag.hand[0].id;
    const scene = hooks.scene();
    drag.target = locate(board, at.x, at.y, id, seen(board, hooks.span()), scene);
    showDrop(hooks.drop, scene, board, drag.target, id);
  }

  /** The pointer let go: the card lands, or is chosen. */
  release(event: PointerEvent): void {
    const [hooks, done, board] = [this.hooks, this.drag, this.hooks.board()];
    this.drag = undefined;
    hooks.drop.line.setAttribute("visibility", "hidden");
    hooks.letGo(event);
    if (!done || !board) return;
    for (const c of done.hand) hooks.node(c.id)?.classList.remove("is-dragging");
    const card = done.hand[0];
    if (!done.moving) {
      hooks.choose(card.id);
      return;
    }
    hooks.dropped();
    const at = hooks.toScene(event);
    const to = { x: card.x + at.x - done.start.x, y: card.y + at.y - done.start.y, span: hooks.span() };
    sendDrop(board, card.id, done.target, to);
    changed();
  }
}
