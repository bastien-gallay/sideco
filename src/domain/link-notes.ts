/**
 * The notes on a link (T333): a note names a link by its pair, as a link has no
 * id. A link without a direction is found either way round, under the pair it
 * keeps. Reversed or moved by one end, the link is taken off and laid again: the
 * board cannot tell that from a removal, so the gesture says where its notes go.
 */
import { CommandError } from "./commands.ts";
import type { BoardEvent, Recorded } from "./events.ts";
import type { Board } from "./workspace.ts";

/** Two cards, the link from the first to the second. */
export interface Pair {
  src: string;
  dst: string;
}

export const samePair = (a: Pair | undefined, b: Pair): boolean => a?.src === b.src && a?.dst === b.dst;

/** The link a note names, under the pair it keeps; refused where no link joins the two. */
export function noteLink(board: Board, pair: Pair): Pair {
  const edge =
    board.edges.find((e) => samePair(e, pair)) ??
    board.edges.find((e) => e.undirected && e.src === pair.dst && e.dst === pair.src);
  if (!edge) throw new CommandError(`no link ${pair.src} → ${pair.dst} on "${board.id}"`);
  return { src: edge.src, dst: edge.dst };
}

/** Where the notes of the link `from` go when it becomes `to`: nothing is said of a link without notes. */
export function notesFollow(board: Board, from: Pair, to: Pair): BoardEvent[] {
  if (!board.notes.some((note) => samePair(note.link, from))) return [];
  return [
    {
      event: "LinkNotesMoved",
      board: board.id,
      src: from.src,
      dst: from.dst,
      newSrc: to.src,
      newDst: to.dst,
    },
  ];
}

/** The fold of LinkNotesMoved: the notes of the old pair name the new one. */
export function moveLinkNotes(board: Board, e: Extract<Recorded, { event: "LinkNotesMoved" }>): void {
  for (const note of board.notes) if (samePair(note.link, e)) note.link = { src: e.newSrc, dst: e.newDst };
}
