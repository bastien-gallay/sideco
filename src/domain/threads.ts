/**
 * A board's notes as discussions: a note opens a thread, its replies follow it.
 */
import type { Board, Element, Note, Thread, Workspace } from "./workspace.ts";

/** The id of the discussion a note belongs to. */
export function threadOf(note: Note): string {
  return note.thread ?? note.id;
}

/** The board's notes as discussions, in the order they were opened. */
export function threads(board: Board): Thread[] {
  const byId = new Map<string, Thread>();
  for (const note of board.notes) {
    const thread = byId.get(threadOf(note));
    if (thread) thread.notes.push(note);
    else byId.set(note.id, { id: note.id, target: note.target, resolved: note.resolved, notes: [note] });
  }
  return [...byId.values()];
}

/**
 * A card's threads live where the card is (T368): once one board alone holds
 * it, they leave the other boards for it, replies and all. A transfer restores
 * the card there before removing it here, so it is the removal that moves them.
 * The same `addedSeq` tells the card from another an older journal gave its id.
 */
export function followCard(ws: Workspace, card: Pick<Element, "id" | "addedSeq">): void {
  const astray = (b: Board): boolean => b.notes.some((note) => note.target === card.id);
  if (!ws.boards.some(astray)) return;
  const holders = ws.boards.flatMap((b) =>
    b.elements.filter((el) => el.id === card.id).map((el) => ({ b, el })),
  );
  const [held] = holders;
  if (holders.length !== 1 || held?.el.addedSeq !== card.addedSeq) return;
  for (const other of ws.boards.filter((b) => b !== held.b && astray(b))) {
    const roots = new Set(
      threads(other)
        .filter((t) => t.target === card.id)
        .map((t) => t.id),
    );
    const [moved, kept] = [
      other.notes.filter((n) => roots.has(threadOf(n))),
      other.notes.filter((n) => !roots.has(threadOf(n))),
    ];
    held.b.notes.push(...moved);
    other.notes = kept;
  }
}
