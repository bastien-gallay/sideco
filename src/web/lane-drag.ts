/**
 * A lane of a kanban carried by its heading, across; a version of a story map by its name, up or down (S501, T679).
 * Held once it moves, so a click or a double click stays the name's own; let go, it goes before the lane the line
 * shows.
 */
import { type Format, findFormat } from "../domain/formats.ts";
import { laneDrop, type Scene, sliceDrop } from "../domain/layout/index.ts";
import { DEFAULT_LANE } from "../domain/story-lanes.ts";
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
  /** A kanban's lane goes across, a story map's version up or down. */
  version: boolean;
  start: number;
  dx: number;
  moving: boolean;
  drop?: { before?: string; at: number };
}

export class LaneDrag {
  private held: Held | undefined;

  constructor(private readonly hooks: LaneDragHooks) {
    // A touch the browser takes for a scroll never comes up: what it held is let go.
    for (const type of ["pointercancel", "lostpointercapture"])
      hooks.root.addEventListener(type, () => this.drop());
  }

  /** The kanban's lane in the hand and how far it was carried, once it moves: the headings carry it too. */
  carried(): Held | undefined {
    return this.held?.moving && !this.held.version ? this.held : undefined;
  }

  /** A lane or a version in the hand, moving: nothing is offered meanwhile. */
  busy(): boolean {
    return this.held?.moving === true;
  }

  /** Takes the lane whose heading, or the version whose name, the pointer pressed; false where it is none. */
  grab(event: PointerEvent): boolean {
    if (!this.hooks.live()) return false;
    const at = this.hooks.toScene(event);
    const target = event.target as Element | null;
    // To sort stays last: it is not carried (T664).
    const named = target?.closest?.<SVGTextElement>("text.slice-label")?.dataset.lane;
    if (named !== undefined && named !== DEFAULT_LANE) {
      this.held = { lane: named, version: true, start: at.y, dx: 0, moving: false };
      return true;
    }
    const head = target?.closest?.<SVGGElement>("g.head.band-lane");
    const band = head ? this.hooks.scene().bands[Number(head.dataset.band)] : undefined;
    const board = this.hooks.board();
    const f: Format | undefined = board ? findFormat(board.format) : undefined;
    if (band?.kind !== "lane" || !f?.ownLanes || f.grid) return false;
    this.held = { lane: band.id, version: false, start: at.x, dx: 0, moving: false };
    return true;
  }

  move(event: PointerEvent): void {
    const { held, hooks } = this;
    const board = hooks.board();
    if (!held || !board) return;
    // No button pressed any more: let go out of the board, or taken by the browser's own scroll.
    if (event.buttons === 0) {
      this.drop();
      return;
    }
    const at = hooks.toScene(event);
    const now = held.version ? at.y : at.x;
    if (!held.moving && Math.abs(now - held.start) > DRAG_THRESHOLD) {
      held.moving = true;
      hooks.root.setPointerCapture(event.pointerId);
      hooks.quiet();
    }
    if (!held.moving) return;
    if (held.version) {
      this.showVersion(held, now);
      return;
    }
    held.dx = now - held.start;
    hooks.hold();
    const drop = laneDrop(board, now, held.lane, seen(board, hooks.span()));
    held.drop = drop && { ...drop, at: drop.x };
    const band = hooks.scene().bands.find((b) => b.kind === "lane" && b.id === held.lane);
    this.line(held.drop && band && { x: held.drop.at - 3, y: band.y, width: 6, height: band.h });
  }

  /** A version carried: the line across the board, on the top of the version it would go before. */
  private showVersion(held: Held, y: number): void {
    const scene = this.hooks.scene();
    const drop = sliceDrop(scene.bands, y, held.lane);
    held.drop = drop && { before: drop.before, at: drop.y };
    this.line(held.drop && { x: 0, y: held.drop.at - 3, width: scene.width, height: 6 });
  }

  /** Shows the line where the lane would land, or hides it where it would land nowhere new. */
  private line(box?: { x: number; y: number; width: number; height: number }): void {
    const { hint } = this.hooks;
    if (!box) {
      hint.setAttribute("visibility", "hidden");
      return;
    }
    hint.classList.add("is-lane-drop");
    for (const [key, value] of Object.entries(box)) hint.setAttribute(key, String(value));
    hint.setAttribute("visibility", "visible");
  }

  /** Lets go of what is held, moving nothing: the pointer was cancelled or lost. */
  drop(): void {
    if (this.held?.moving) this.line();
    this.held = undefined;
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
