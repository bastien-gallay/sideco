/**
 * A card's parent, distinct from its links (T455, S451): a kanban's task is attached to its story by a
 * gesture of its own, and a link between them is a relation only. Which kinds take a parent is read from
 * the format: the kind a card is split into (`leadsTo.splits`).
 *
 * The journal is not rewritten: a link from a story to its task laid before T455 is read as an
 * attachment, and one laid since carries `relation` to stay a link.
 */
import type { BoardEvent } from "./events.ts";
import { findFormat, findType } from "./formats.ts";
import type { Board, Element } from "./model.ts";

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

const find = (board: Board, id: string): Element | undefined => board.elements.find((e) => e.id === id);

/**
 * A link written now between a card and one of its kind of parts stays a link: it says so, where an older
 * journal's would be read as an attachment.
 */
export function asRelation(board: Board, e: BoardEvent): BoardEvent {
  if (e.event !== "EdgeAdded" || e.undirected || e.relation) return e;
  return holds(board, find(board, e.src), find(board, e.dst)) ? { ...e, relation: true } : e;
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
  if (board.edges.some((edge) => edge.src === e.src && edge.dst === e.dst)) return undefined;
  const child = find(board, e.dst);
  return child?.parent === e.src ? child : undefined;
}
