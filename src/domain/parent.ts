/**
 * A card's parent, distinct from its links (T455, S451): a kanban's task is attached to its story by a
 * gesture of its own, and a link between them is a relation only. Which kinds take a parent is read from
 * the format: the kind a card is split into (`leadsTo.splits`).
 *
 * The journal is not rewritten: a link from a story to its task laid before T455 is read as an
 * attachment, and every link laid since carries `relation` to stay a link, whatever its ends: a card
 * added by the same command is not on the board yet when the link is written.
 */
import type { BoardEvent } from "./events.ts";
import { findFormat, findType } from "./formats.ts";
import { type Board, type Element, samePair } from "./model.ts";

type Kinds = Pick<Element, "type">;

/** Whether a card of the kind of `child` is a part of one of the kind of `parent`: a task of a story. */
export function holds(
  board: Pick<Board, "format">,
  parent: Kinds | undefined,
  child: Kinds | undefined,
): boolean {
  const format = findFormat(board.format);
  if (!format || !parent || !child) return false;
  const leads = findType(format, parent.type)?.leadsTo;
  return leads?.splits === true && leads.type === child.type;
}

const find = (board: Pick<Board, "elements">, id: string): Element | undefined =>
  board.elements.find((e) => e.id === id);

/** A link written now stays a link: it says so, where an older journal's would be read as an attachment. */
export function asRelation(e: BoardEvent): BoardEvent {
  return e.event !== "EdgeAdded" || e.undirected || e.relation ? e : { ...e, relation: true };
}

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
