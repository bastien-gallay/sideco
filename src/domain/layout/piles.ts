/**
 * A retro's cards that say the same, as one pile (T458, S455): the card put on top (T460), else the oldest, on top, the others under it,
 * out of the lane. One of the group in another lane keeps its place there, and names the top. The top's +N counts
 * the whole group; its pile, the cards under it in its lane.
 */
import { gatherable, seenFirst } from "../groups.ts";
import { type Board, type Element, findElement } from "../workspace.ts";

/** A card of a lane, and whether it stands under its story (T457); on top of a pile, how many are under it. */
export interface Stacked {
  e: Element;
  under?: true;
  pile?: number;
}

/**
 * Each card under a pile, and its top: the oldest of its group, in its lane (T458). One pass over the board, one
 * sort a group: the card a gathered card is seen as, as kin.ts's rootOf says it.
 */
function topsOf(board: Board): Map<Element, Element> {
  const groups = new Map<string, Element[]>();
  for (const e of board.elements)
    if (e.group !== undefined && gatherable(board, e, e))
      groups.set(e.group, [...(groups.get(e.group) ?? []), e]);
  const tops = new Map<Element, Element>();
  for (const members of groups.values()) {
    const [top, ...rest] = members.sort(seenFirst);
    for (const e of rest) if (top && e.lane === top.lane) tops.set(e, top);
  }
  return tops;
}

/**
 * The piles of a board as the page lays them (T669): each top, then the cards under it in its lane, oldest
 * first. A card of the group in another lane stands there and is no part of it. For the exports.
 */
export function pilesOf(board: Board): Element[][] {
  const piles = new Map<Element, Element[]>();
  for (const [e, top] of topsOf(board)) piles.set(top, [...(piles.get(top) ?? []), e]);
  return [...piles].map(([top, under]) => [top, ...under.sort(seenFirst)]);
}

/** The card that shows for `id`: its pile's top where it is under one, else itself. */
export function shownAs(board: Board, id: string): string {
  const e = findElement(board, id);
  return (e && topsOf(board).get(e)?.id) ?? id;
}

/**
 * The cards of a lane, each group piled on its top where the top is in the lane. A pile the reader `opened` (T459)
 * lays every card of it right under its top, a little in, as a story's tasks folded.
 */
export function piled(board: Board, here: readonly Element[], opened?: ReadonlySet<string>): Stacked[] {
  const tops = topsOf(board);
  const under = new Map<Element, Element[]>();
  for (const e of here) {
    const top = tops.get(e);
    if (!top) continue;
    const pile = under.get(top) ?? [];
    pile.push(e);
    under.set(top, pile);
  }
  return here.flatMap((e): Stacked[] => {
    if (tops.has(e)) return [];
    const pile = under.get(e) ?? [];
    if (pile.length === 0) return [{ e }];
    if (!opened?.has(e.id)) return [{ e, pile: pile.length }];
    return [{ e }, ...pile.map((card) => ({ e: card, under: true as const }))];
  });
}

/** The piles open for the cards the reader works on, chosen or holding the keyboard, by their top (T459). */
export function pilesOpenFor(board: Board, ids: readonly (string | null | undefined)[]): Set<string> {
  const tops = topsOf(board);
  const piles = new Set(tops.values());
  const open = new Set<string>();
  for (const id of ids) {
    const e = id ? findElement(board, id) : undefined;
    const top = e && (tops.get(e) ?? e);
    if (top && piles.has(top)) open.add(top.id);
  }
  return open;
}
