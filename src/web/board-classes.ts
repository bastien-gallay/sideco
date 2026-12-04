/**
 * What the board's host says of the board on screen, for styles.css to read (out of board-view.ts, T443):
 * a link being drawn, a moment of the past, a timeline's steps, or lanes of the board's own.
 */
import { type Format, findFormat } from "../domain/formats.ts";
import type { Board } from "../domain/workspace.ts";
import { isLive, state } from "./store.ts";

/** Whether the board's lanes are its own, reached by the keyboard: a kanban's or a retro's, never a grid's. */
export const ownLanes = (format: Format | undefined): boolean => Boolean(format?.ownLanes && !format.grid);

export function dressHost(host: HTMLElement, board: Board | undefined): void {
  const format = board ? findFormat(board.format) : undefined;
  host.classList.toggle("is-linking", state.linking !== null);
  host.classList.toggle("is-past", !isLive());
  host.classList.toggle("has-steps", format?.layout === "timeline");
  host.classList.toggle("has-own-lanes", ownLanes(format));
}
