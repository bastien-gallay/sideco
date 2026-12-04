/**
 * A retro's cards that say the same, as one pile (T458, S455): the oldest of the group on top, the others under it,
 * out of the lane. One of the group in another lane keeps its place there, and names the top. The top's +N counts
 * the whole group; its pile, the cards under it in its lane.
 */
import { gatherable } from "../groups.ts";
import { rootOf } from "../kin.ts";
import { type Board, type Element, findElement } from "../workspace.ts";

/** A card of a lane, and whether it stands under its story (T457); on top of a pile, how many are under it. */
export interface Stacked {
  e: Element;
  under?: true;
  pile?: number;
}

/** The top of the pile a card is under in its lane, or undefined where it stands on its own. */
function topOf(board: Board, e: Element): Element | undefined {
  if (e.group === undefined || !gatherable(board, e, e)) return undefined;
  const top = findElement(board, rootOf(board, e.id));
  return top && top !== e && top.lane === e.lane ? top : undefined;
}

/** The card that shows for `id`: its pile's top where it is under one, else itself. */
export function shownAs(board: Board, id: string): string {
  const e = findElement(board, id);
  return (e && topOf(board, e)?.id) ?? id;
}

/** The cards of a lane, each group piled on its top where the top is in the lane. */
export function piled(board: Board, here: readonly Element[]): Stacked[] {
  const tops = new Map(here.map((e) => [e, topOf(board, e)]));
  const under = new Map<Element, number>();
  for (const top of tops.values()) if (top) under.set(top, (under.get(top) ?? 0) + 1);
  return here.flatMap((e): Stacked[] => {
    if (tops.get(e)) return [];
    const pile = under.get(e);
    return [pile ? { e, pile } : { e }];
  });
}
