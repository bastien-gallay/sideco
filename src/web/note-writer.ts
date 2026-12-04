/**
 * A note written from the board, in a field under what it is about: sent, the
 * note is shown in the Notes tab, where it will be answered. Taken out of
 * board-view.ts, which is at its ceiling.
 */
import type { CardEditor } from "./card-editor.ts";
import { t } from "./locale.ts";
import { send } from "./store.ts";

/** What writing a note needs of the board: its editor, its id, how a send is saved, and where a note is shown. */
export interface NoteWriting {
  editor: Pick<CardEditor, "open">;
  board: string;
  saved: (sending: Promise<unknown>) => Promise<boolean>;
  shown: (on: string) => void;
}

/** A note on a card, written under the card's box. */
export function writeNoteOn(w: NoteWriting, box: DOMRect, id: string): void {
  w.editor.open(
    new DOMRect(box.left, box.bottom + 6, 300, 96),
    "",
    t.noteOnPlaceholder(id),
    { fill: "var(--surface)", ink: "var(--ink)" },
    (text) => {
      const sent = w.saved(send({ kind: "note", board: w.board, text, target: id }));
      void sent.then((ok) => ok && w.shown(id));
      return sent;
    },
    { name: t.noteOn(id), lines: true, from: id },
  );
}
