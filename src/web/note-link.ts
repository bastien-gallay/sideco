/**
 * Where a link to a note lands (T406): the discussion it belongs to, on its
 * card when the card is there, open or closed. A note no longer there leaves
 * its id alone, for the page to say so.
 */
import { threadOf } from "../domain/threads.ts";
import { type Board, findElement } from "../domain/workspace.ts";

export interface NoteArrival {
  id: string;
  /** The discussion: the note that opened it. */
  thread?: string;
  card?: string;
}

export function noteArrival(board: Board, id: string): NoteArrival {
  const note = board.notes.find((n) => n.id === id);
  if (!note) return { id };
  const thread = threadOf(note);
  const opening = board.notes.find((n) => n.id === thread) ?? note;
  const card = opening.target && findElement(board, opening.target) ? opening.target : undefined;
  return { id, thread, ...(card ? { card } : {}) };
}
