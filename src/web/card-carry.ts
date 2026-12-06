/**
 * A card carried by the pointer: taken on a press, lifted once it moved a few pixels, drawn under
 * the pointer while the board shows where it would land, and let go where the pointer let it go.
 * Not moved, it is chosen instead.
 */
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
  hint: SVGRectElement;
  line: SVGRectElement;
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
  /** Puts away the line a carry draws, and lets the pointer go. */
  letGo(event: PointerEvent): void;
}

interface Carry {
  id: string;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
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
    return this.drag?.moving === true && this.drag.id === id;
  }

  /** A card pressed: held, not yet lifted. */
  grab(id: string, event: PointerEvent): void {
    const start = this.hooks.toScene(event);
    const card = this.hooks.scene().cards.find((c) => c.id === id);
    if (!card) return;
    this.drag = {
      id,
      startX: start.x,
      startY: start.y,
      dx: start.x - card.x,
      dy: start.y - card.y,
      moving: false,
      target: { kind: "none" },
    };
    this.hooks.root.setPointerCapture(event.pointerId);
  }

  move(event: PointerEvent): void {
    const [hooks, drag, board] = [this.hooks, this.drag, this.hooks.board()];
    if (!drag || !board) return;
    const at = hooks.toScene(event);
    const movable = isLive() && !state.linking;
    if (!drag.moving && movable && Math.hypot(at.x - drag.startX, at.y - drag.startY) > DRAG_THRESHOLD) {
      drag.moving = true;
      hooks.lifted();
      hooks.node(drag.id)?.classList.add("is-dragging");
    }
    if (!drag.moving) return;
    const g = hooks.node(drag.id);
    if (g) g.style.transform = `translate(${at.x - drag.dx}px, ${at.y - drag.dy}px)`;
    drag.target = locate(board, at.x, at.y, drag.id, seen(board, hooks.span()));
    showDrop({ hint: hooks.hint, line: hooks.line }, hooks.scene(), board, drag.target, drag.id);
  }

  /** The pointer let go: the card lands, or is chosen. */
  release(event: PointerEvent): void {
    const [hooks, done, board] = [this.hooks, this.drag, this.hooks.board()];
    this.drag = undefined;
    hooks.line.setAttribute("visibility", "hidden");
    hooks.letGo(event);
    if (!done || !board) return;
    hooks.node(done.id)?.classList.remove("is-dragging");
    if (!done.moving) {
      hooks.choose(done.id);
      return;
    }
    hooks.dropped();
    const at = hooks.toScene(event);
    sendDrop(board, done.id, done.target, { x: at.x - done.dx, y: at.y - done.dy, span: hooks.span() });
    changed();
  }
}
