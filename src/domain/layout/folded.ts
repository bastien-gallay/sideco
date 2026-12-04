/**
 * A kanban viewed folded (T457, S451): each story with its tasks right under it, a little in from the left, in its
 * lane; the plain view, the default, keeps the board's order. A task whose story is in another lane keeps its place
 * there, and its ↳ S1.
 *
 * A retro's group is piled first (piles.ts, T458).
 */
import { parentOf } from "../parent.ts";
import type { Board, Element } from "../workspace.ts";
import { piled, type Stacked } from "./piles.ts";

export type { Stacked };

/** The cards of a lane in the order the board shows them; `without`, a card in the human's hand, takes no place. */
export function laneStack(
  board: Board,
  lane: string,
  { without, opened }: { without?: string; opened?: ReadonlySet<string> } = {},
): Stacked[] {
  const here = piled(
    board,
    board.elements.filter((e) => e.lane === lane && e.id !== without),
    opened,
  );
  if (board.view !== "folded") return here;
  // A pile folded keeps its sheets: its top stands as any card, with the room of its sheets.
  const piles = new Map(here.map(({ e, pile }) => [e, pile]));
  return foldedOf(
    board,
    here.map(({ e }) => e),
  ).map((stacked) => {
    const pile = piles.get(stacked.e);
    return pile ? { ...stacked, pile } : stacked;
  });
}

/** A lane folded: each task under its story when the story is in the lane too. */
function foldedOf(board: Board, here: Element[]): Stacked[] {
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
