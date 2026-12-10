/**
 * A lane of a kanban carried by its heading: held once the heading moves, so a click or a double click stays the
 * heading's own; let go, it goes before the lane the line shows.
 */
import { type Format, findFormat } from "../domain/formats.ts";
import { laneDrop, type Scene } from "../domain/layout/index.ts";
import type { Board } from "../domain/workspace.ts";
import { DRAG_THRESHOLD } from "./card-carry.ts";
import { seen } from "./lane-fold.ts";
import { send } from "./store.ts";

export interface LaneDragHooks {
  root: SVGSVGElement;
  /** The line that shows where the lane would land. */
  hint: SVGRectElement;
  scene: () => Scene;
  board: () => Board | undefined;
  toScene: (event: PointerEvent) => { x: number; y: number };
  /** What of the board is drawn, as layoutBoard reads it. */
  span: () => number | undefined;
  live: () => boolean;
  /** The headings follow the lane in the hand. */
  hold: () => void;
  /** Nothing is offered while a lane is carried. */
  quiet: () => void;
  letGo: (event: PointerEvent) => void;
  /** The drop ends with a click on the board, which is no choice. */
  dropped: () => void;
}

interface Held {
  lane: string;
  startX: number;
  dx: number;
  moving: boolean;
  drop?: { before?: string; x: number };
}

export class LaneDrag {
  private held: Held | undefined;

  constructor(private readonly hooks: LaneDragHooks) {}

  /** The lane in the hand and how far it was carried, once it moves: the headings carry it too. */
  carried(): Held | undefined {
    return this.held?.moving ? this.held : undefined;
  }

  /** Takes the lane whose heading the pointer pressed; false where it is none. */
  grab(event: PointerEvent): boolean {
    const head = (event.target as Element | null)?.closest?.<SVGGElement>("g.head.band-lane");
    const band = head ? this.hooks.scene().bands[Number(head.dataset.band)] : undefined;
    const board = this.hooks.board();
    const f: Format | undefined = board ? findFormat(board.format) : undefined;
    if (band?.kind !== "lane" || !this.hooks.live() || !f?.ownLanes || f.grid) return false;
    this.held = { lane: band.id, startX: this.hooks.toScene(event).x, dx: 0, moving: false };
    return true;
  }

  move(event: PointerEvent): void {
    const { held, hooks } = this;
    const board = hooks.board();
    if (!held || !board) return;
    const x = hooks.toScene(event).x;
    if (!held.moving && Math.abs(x - held.startX) > DRAG_THRESHOLD) {
      held.moving = true;
      hooks.root.setPointerCapture(event.pointerId);
      hooks.quiet();
    }
    if (!held.moving) return;
    held.dx = x - held.startX;
    hooks.hold();
    held.drop = laneDrop(board, x, held.lane, seen(board, hooks.span()));
    const band = hooks.scene().bands.find((b) => b.kind === "lane" && b.id === held.lane);
    const { hint } = hooks;
    if (!held.drop || !band) {
      hint.setAttribute("visibility", "hidden");
      return;
    }
    hint.classList.add("is-lane-drop");
    hint.setAttribute("x", String(held.drop.x - 3));
    hint.setAttribute("y", String(band.y));
    hint.setAttribute("width", "6");
    hint.setAttribute("height", String(band.h));
    hint.setAttribute("visibility", "visible");
  }

  /** Lets the lane go, if one is held: false where none is, so the pointer's release goes on to a card. */
  release(event: PointerEvent): boolean {
    const { held, hooks } = this;
    this.held = undefined;
    if (!held) return false;
    hooks.letGo(event);
    const board = hooks.board();
    if (!held.moving || !board) return true;
    hooks.dropped();
    hooks.hold();
    if (held.drop)
      void send({
        kind: "move-lane",
        board: board.id,
        lane: held.lane,
        ...(held.drop.before ? { before: held.drop.before } : {}),
      });
    return true;
  }
}
