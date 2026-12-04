/**
 * A group of cards that say the same (T456, S451): a retro's points gathered as
 * one idea. A group has no direction: each card of it carries the group's id and
 * plays the same part. The oldest is the one seen, which counts the others.
 *
 * The journal is not rewritten: a link from one point to another laid before
 * T456 is read as a group, where a link laid since carries `relation` and stays
 * a link (T455). The gestures that make a group are in groups-decide.ts.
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

/** The cards of a group on the board, the oldest first: it is the one seen. */
export function membersOf(board: Pick<Board, "elements">, group: string | undefined): Element[] {
  if (group === undefined) return [];
  return board.elements.filter((el) => el.group === group).sort(oldestFirst);
}

/** The cards with the rest of their groups, once each and the oldest first: those a gather of them joins. */
export function withTheirGroups(board: Pick<Board, "elements">, cards: readonly Element[]): Element[] {
  const all = cards.flatMap((el) => (el.group === undefined ? [el] : membersOf(board, el.group)));
  return [...new Set(all)].sort(oldestFirst);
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
