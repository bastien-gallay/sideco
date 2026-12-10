/**
 * A group of cards that say the same (T456, S451): a retro's points gathered as
 * one idea. A group has no direction: each card of it carries the group's id and
 * plays the same part. The one seen counts the others: the card put on top
 * last (T460), else the oldest.
 *
 * The journal is not rewritten: a link from one point to another that an older
 * Sideco laid is read as a group, until the journal says its version (T464). The
 * gestures that make a group are in groups-decide.ts.
 */
import { findFormat, findType } from "./formats.ts";
import { type Board, type Element, samePair } from "./model.ts";

type Kinds = Pick<Element, "type">;

const find = (board: Pick<Board, "elements">, id: string): Element | undefined =>
  board.elements.find((e) => e.id === id);

/** Whether two cards can be one idea: of the same kind, a kind that gathers. */
export function gatherable(
  board: Pick<Board, "format">,
  a: Kinds | undefined,
  b: Kinds | undefined,
): boolean {
  const format = findFormat(board.format);
  if (!format || !a || !b) return false;
  return findType(format, a.type)?.gathers === true && a.type === b.type;
}

const oldestFirst = (a: Element, b: Element): number => a.addedSeq - b.addedSeq;

/** The one seen first: the card put on top last (T460), else the oldest. */
export const seenFirst = (a: Element, b: Element): number =>
  (b.topped ?? 0) - (a.topped ?? 0) || oldestFirst(a, b);

/** The cards of a group on the board, the one seen first: its top. */
export function membersOf(board: Pick<Board, "elements">, group: string | undefined): Element[] {
  if (group === undefined) return [];
  return board.elements.filter((el) => el.group === group).sort(seenFirst);
}

/** The piles of a board (T669): each group of cards that gather, more than one, its top first. */
export function pilesOf(board: Pick<Board, "elements" | "format">): Element[][] {
  const groups = new Map<string, Element[]>();
  for (const el of board.elements)
    if (el.group !== undefined && gatherable(board, el, el))
      groups.set(el.group, [...(groups.get(el.group) ?? []), el]);
  return [...groups.values()]
    .filter((members) => members.length > 1)
    .map((members) => members.sort(seenFirst));
}

/** The cards with the rest of their groups, once each and the one seen first: those a gather of them joins. */
export function withTheirGroups(board: Pick<Board, "elements">, cards: readonly Element[]): Element[] {
  const all = cards.flatMap((el) => (el.group === undefined ? [el] : membersOf(board, el.group)));
  return [...new Set(all)].sort(seenFirst);
}

/** An older journal's link from a point to another, read as one group: the cards it gathers, and in which group. */
export function gatheredByLink(
  board: Board,
  e: { src: string; dst: string; relation?: true; undirected?: true; seq: number },
): { cards: Element[]; group: string } | undefined {
  if (e.relation || e.undirected) return undefined;
  const [src, dst] = [find(board, e.src), find(board, e.dst)];
  if (!src || !dst || !gatherable(board, src, dst)) return undefined;
  return { cards: withTheirGroups(board, [src, dst]), group: src.group ?? dst.group ?? `g${e.seq}` };
}

/** An older journal's link taken off, where it was read as a group: the card it takes out. */
export function scatteredByUnlink(board: Board, e: { src: string; dst: string }): Element | undefined {
  if (board.edges.some((edge) => samePair(edge, e))) return undefined;
  const [src, dst] = [find(board, e.src), find(board, e.dst)];
  return src && dst && dst.group !== undefined && dst.group === src.group && gatherable(board, src, dst)
    ? dst
    : undefined;
}
