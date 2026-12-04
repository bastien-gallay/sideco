/**
 * The card chosen lives in the address, `#/b/BOARD/ID` (out of main.ts, T171):
 * a reload, a restart of the companion or a link pasted elsewhere comes back on
 * it, centred and lit up, the keyboard on it. This module chooses the card the
 * address names once the journal is replayed, then keeps the address on the
 * choice; main.ts paints, and asks which card is arriving.
 */
import { readLink } from "../domain/links.ts";
import { type NoteArrival, noteArrival } from "./note-link.ts";
import {
  caughtUpYet,
  currentBoard,
  forgottenTimes,
  linkedCard,
  markFresh,
  showChosen,
  state,
} from "./store.ts";

/** The card the address names, or the card of the note it names (T406). */
const linkedNote = () => {
  const link = readLink(location.hash);
  return link?.note ? { board: link.board, id: link.note } : undefined;
};

let toRestore = linkedCard();
let noteToRestore = linkedNote();
const follow = () => {
  toRestore = linkedCard();
  noteToRestore = linkedNote();
};
window.addEventListener("hashchange", follow);
/** The address as the last repaint left it. */
let seen = location.hash;
/** The journal dropped (a restart) since the last repaint: what the address names is to be chosen again. */
let forgottenSeen = 0;

/** A note reached by its address, once its board is painted: its discussion is shown, or its absence said. */
let noteArriving: (NoteArrival & { board: string }) | undefined;

/** A card reached by its address, or found on another board: the keyboard lands on it once its board is painted. */
let arriving: { board: string; id: string } | undefined;

/** Once the journal is replayed (again, after a restart): the card linked is chosen, then the address follows the choice. */
export function keepChosen(board: string | undefined): void {
  // An address that changed since the last repaint, the page not having written it, is a link not yet
  // followed: its hashchange may come after this repaint, whose showChosen would write over it (T434).
  // Followed here, it is followed again when its hashchange comes, which clears the choice (store.ts).
  if (location.hash !== seen && caughtUpYet() && board) follow();
  // Dropped and replayed whole before any repaint, as on a busy runner, the journal left no repaint to
  // see it unread: the address's card and note are taken here all the same (T444).
  if (forgottenTimes() !== forgottenSeen) {
    forgottenSeen = forgottenTimes();
    takeAddress();
  }
  keepAddress(board);
  seen = location.hash;
}

/** What the address names, kept to be chosen once the journal is all here, unless something is kept already. */
function takeAddress(): void {
  toRestore ??= linkedCard();
  noteToRestore ??= linkedNote();
}

function keepAddress(board: string | undefined): void {
  if (!caughtUpYet()) {
    takeAddress();
    return;
  }
  if (!board) return;
  const shown = currentBoard();
  if (noteToRestore?.board === board && shown) {
    noteArriving = { board, ...noteArrival(shown, noteToRestore.id) };
    // Its card is chosen, as a link to the card would; a note of the board alone leaves none chosen.
    toRestore = noteArriving.card ? { board, id: noteArriving.card } : undefined;
    if (!toRestore) state.selected = null;
  }
  noteToRestore = undefined;
  const kept = toRestore;
  toRestore = undefined;
  if (kept?.board === board && currentBoard()?.elements.some((e) => e.id === kept.id)) {
    state.selected = kept.id;
    arriving = kept;
    markFresh(`${board}/${kept.id}`);
  }
  showChosen(board, state.selected);
}

/** The note arriving on `board`, once: the page opens its discussion, or says it is gone. */
export function noteArrived(board: string | undefined): NoteArrival | undefined {
  if (!noteArriving || noteArriving.board !== board) return undefined;
  const note = noteArriving;
  noteArriving = undefined;
  return note;
}

/** The card arriving on `board`, once: the page gives it the keyboard when the board is painted. */
export function arrived(board: string | undefined): string | undefined {
  if (!arriving || arriving.board !== board) return undefined;
  const { id } = arriving;
  arriving = undefined;
  return id;
}
