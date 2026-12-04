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

/**
 * The cards of a lane, each group piled on its top where the top is in the lane. A pile the reader `opened` (T459)
 * lays every card of it right under its top, a little in, as a story's tasks folded.
 */
export function piled(board: Board, here: readonly Element[], opened?: ReadonlySet<string>): Stacked[] {
  const tops = new Map(here.map((e) => [e, topOf(board, e)]));
  const under = new Map<Element, Element[]>();
  for (const [e, top] of tops) if (top) under.set(top, [...(under.get(top) ?? []), e]);
  return here.flatMap((e): Stacked[] => {
    if (tops.get(e)) return [];
    const pile = under.get(e) ?? [];
    if (pile.length === 0) return [{ e }];
    if (!opened?.has(e.id)) return [{ e, pile: pile.length }];
    return [{ e }, ...pile.map((card) => ({ e: card, under: true as const }))];
  });
}

/** The piles open for the cards the reader works on, chosen or holding the keyboard, by their top (T459). */
export function pilesOpenFor(board: Board, ids: readonly (string | null | undefined)[]): Set<string> {
  const open = new Set<string>();
  for (const id of ids) {
    const e = id ? findElement(board, id) : undefined;
    if (!e) continue;
    const top = topOf(board, e) ?? e;
    if (board.elements.some((other) => topOf(board, other) === top)) open.add(top.id);
  }
  return open;
}
