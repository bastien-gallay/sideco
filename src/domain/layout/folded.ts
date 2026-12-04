/**
 * A kanban viewed folded (T457, S451): each story with its tasks right under it, a little in from the left, in its
 * lane; the plain view, the default, keeps the board's order. A task whose story is in another lane keeps its place
 * there, and its ↳ S1.
 *
 * A retro's cards that say the same are one pile (T458, S455): the oldest of the group on top, the others under it,
 * out of the lane; one of the group in another lane keeps its place there, and names the top.
 */
import { gatherable, membersOf } from "../groups.ts";
import { parentOf } from "../parent.ts";
import type { Board, Element } from "../workspace.ts";

/** A card of a lane, and whether it stands under its story; on top of a pile, how many cards are under it. */
export interface Stacked {
  e: Element;
  under?: true;
  pile?: number;
}

/** The cards of a lane in the order the board shows them; `without`, a card in the human's hand, takes no place. */
export function laneStack(board: Board, lane: string, without?: string): Stacked[] {
  const here = piled(
    board,
    board.elements.filter((e) => e.lane === lane && e.id !== without),
  );
  if (board.view !== "folded") return here;
  return foldedOf(
    board,
    here.map(({ e }) => e),
  );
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

/** The cards of a lane with each group piled on its top, the oldest of the group, where the top is in the lane. */
function piled(board: Board, here: Element[]): Stacked[] {
  const tops = new Map<string, Element | undefined>();
  const topOf = (e: Element): Element | undefined => {
    if (e.group === undefined || !gatherable(board, e, e)) return undefined;
    if (!tops.has(e.group)) tops.set(e.group, membersOf(board, e.group)[0]);
    const top = tops.get(e.group);
    return top && top !== e && here.includes(top) ? top : undefined;
  };
  const under = new Map<Element, number>();
  for (const e of here) {
    const top = topOf(e);
    if (top) under.set(top, (under.get(top) ?? 0) + 1);
  }
  return here.flatMap((e): Stacked[] => {
    if (topOf(e)) return [];
    const pile = under.get(e);
    return [pile ? { e, pile } : { e }];
  });
}
