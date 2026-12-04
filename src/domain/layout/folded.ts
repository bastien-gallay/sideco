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

/** How far in a task stands under its story. */
export const UNDER_IN = 16;
/** Between a card and a task under it: they read as one block. */
export const UNDER_GAP = 4;

/** The cards of a lane in the order the board shows them; `without`, a card in the human's hand, takes no place. */
export function laneStack(board: Board, lane: string, without?: string): Stacked[] {
  const here = board.elements.filter((e) => e.lane === lane && e.id !== without);
  if (board.view !== "folded") return here.map((e) => ({ e }));
  const under = (e: Element): Element | undefined => {
    const parent = parentOf(board, e);
    return parent && here.includes(parent) ? parent : undefined;
  };
  return here.flatMap((e): Stacked[] =>
    under(e)
      ? []
      : [
          { e },
          ...here.filter((task) => under(task) === e).map((task) => ({ e: task, under: true as const })),
        ],
  );
}
