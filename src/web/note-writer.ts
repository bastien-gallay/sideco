/**
 * A note written from the board, in a field under what it is about: sent, the
 * note is shown in the Notes tab, where it will be answered. Taken out of
 * board-view.ts, which is at its ceiling.
 */

import { type Pair, pairKey } from "../domain/model.ts";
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
  write(w, box, id, id, { target: id });
}

/** A note on a link, written under its bar (T333): its discussions are told by its pair, `T1>T2`. */
export function writeNoteOnLink(w: NoteWriting, box: DOMRect, link: Pair): void {
  // The pair alone: a link picked also carries where it was clicked.
  const pair = { src: link.src, dst: link.dst };
  // Its card at the start keeps the field: gone, the link is gone with it.
  write(w, box, pairKey(pair), pair.src, { link: pair });
}

function write(
  w: NoteWriting,
  box: DOMRect,
  on: string,
  from: string,
  about: { target: string } | { link: Pair },
) {
  w.editor.open(
    new DOMRect(box.left, box.bottom + 6, 300, 96),
    "",
    t.noteOnPlaceholder(on),
    { fill: "var(--surface)", ink: "var(--ink)" },
    (text) => {
      const sent = w.saved(send({ kind: "note", board: w.board, text, ...about }));
      void sent.then((ok) => ok && w.shown(on));
      return sent;
    },
    { name: t.noteOn(on), lines: true, from, note: on },
  );
}
