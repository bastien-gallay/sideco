/**
 * A card's parent, distinct from its links (T455, S451): a kanban's task is attached to its story by a
 * gesture of its own, and a link between them is a relation only. Which kinds take a parent is read from
 * the format: the kind a card is split into (`leadsTo.splits`).
 *
 * The journal is not rewritten: a link from a story to its task that an older Sideco laid is read as
 * an attachment, until the journal says its version (T464); one laid between T455 and then carries
 * `relation`, and stays a link.
 */
import { findFormat, findType } from "./formats.ts";
import { type Board, type Element, samePair } from "./model.ts";

type Kinds = Pick<Element, "type">;

/** Whether a card of the kind of `child` is a part of one of the kind of `parent`: a task of a story, a container in its system. */
export function holds(
  board: Pick<Board, "format">,
  parent: Kinds | undefined,
  child: Kinds | undefined,
): boolean {
  return splits(board, parent, child) || frames(board, parent, child);
}

const typeOf = (board: Pick<Board, "format">, card: Kinds | undefined) => {
  const format = findFormat(board.format);
  return format && card ? findType(format, card.type) : undefined;
};

/** A part counted done among the parts of its parent: a task of a story (S323). */
export function splits(
  board: Pick<Board, "format">,
  parent: Kinds | undefined,
  child: Kinds | undefined,
): boolean {
  const leads = typeOf(board, parent)?.leadsTo;
  return child !== undefined && leads?.splits === true && leads.type === child.type;
}

/** A part drawn inside its parent, as a frame round it: a container in its system (S456). */
export function frames(
  board: Pick<Board, "format">,
  parent: Kinds | undefined,
  child: Kinds | undefined,
): boolean {
  return child !== undefined && typeOf(board, parent)?.frames?.includes(child.type) === true;
}

const find = (board: Pick<Board, "elements">, id: string): Element | undefined =>
  board.elements.find((e) => e.id === id);

/**
 * The card's parent as long as it holds (T455): on the board, and of the kind that splits into the card's.
 * A parent removed is kept on the card, so that undo gives the part back; nothing reads it meanwhile.
 */
export function parentOf(
  board: Pick<Board, "format" | "elements">,
  el: Pick<Element, "type" | "parent">,
): Element | undefined {
  const parent = el.parent === undefined ? undefined : find(board, el.parent);
  return holds(board, parent, el) ? parent : undefined;
}

/**
 * The frames of a board, each with the cards it holds, in the board's order (T486, S456): a card's parent
 * as long as it frames it (a C4 system its containers), not a story its tasks. One level: a frame inside another is not one, its cards stand as they are.
 */
export function framesOf(board: Pick<Board, "format" | "elements">): Map<Element, Element[]> {
  // Once each by its id: a Snap diagram reads them on every paint.
  const byId = new Map(board.elements.map((e) => [e.id, e]));
  const parent = (el: Element): Element | undefined => {
    const p = el.parent === undefined ? undefined : byId.get(el.parent);
    return frames(board, p, el) ? p : undefined;
  };
  const held = new Map<Element, Element[]>();
  for (const e of board.elements) {
    const frame = parent(e);
    if (frame && !parent(frame)) held.set(frame, [...(held.get(frame) ?? []), e]);
  }
  return held;
}

/** An older journal's link from a card to its part, read as the part's parent: the first such link only. */
export function attachedByLink(
  board: Board,
  e: { src: string; dst: string; relation?: true; undirected?: true },
) {
  if (e.relation || e.undirected) return undefined;
  const child = find(board, e.dst);
  if (!child || (child.parent !== undefined && child.parent !== e.src)) return undefined;
  return holds(board, find(board, e.src), child) ? child : undefined;
}

/** An older journal's link taken off, where it was read as an attachment: the part it lets go. */
export function detachedByUnlink(board: Board, e: { src: string; dst: string }): Element | undefined {
  if (board.edges.some((edge) => samePair(edge, e))) return undefined;
  const child = find(board, e.dst);
  return child?.parent === e.src ? child : undefined;
}
