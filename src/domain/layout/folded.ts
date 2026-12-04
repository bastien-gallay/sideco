/**
 * A kanban viewed folded (T457, S451): each story with its tasks right under it, a little in from the left, in its
 * lane; the plain view, the default, keeps the board's order. A task whose story is in another lane keeps its place
 * there, and its ↳ S1.
 */
import { parentOf } from "../parent.ts";
import type { Board, Element } from "../workspace.ts";

/** A card of a lane, and whether it stands under its story. */
export interface Stacked {
  e: Element;
  under?: true;
}

/** The cards of a lane in the order the board shows them; `without`, a card in the human's hand, takes no place. */
export function laneStack(board: Board, lane: string, without?: string): Stacked[] {
  const here = board.elements.filter((e) => e.lane === lane && e.id !== without);
  if (board.view !== "folded") return here.map((e) => ({ e }));
  // Each task under its story when the story is in the lane too: one pass, then the others in their order.
  const parts = new Map<Element, Element[]>();
  for (const e of here) {
    const parent = parentOf(board, e);
    if (parent) parts.set(parent, [...(parts.get(parent) ?? []), e]);
  }
  const held = new Set([...parts].flatMap(([parent, tasks]) => (here.includes(parent) ? tasks : [])));
  return here.flatMap((e): Stacked[] =>
    held.has(e)
      ? []
      : [
          { e },
          ...(here.includes(e) ? (parts.get(e) ?? []) : []).map((task) => ({
            e: task,
            under: true as const,
          })),
        ],
  );
}
