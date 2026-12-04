/**
 * The notes of a link, from its bar (T333): Note writes one about the relation,
 * Notes shows the open ones in the Notes tab, where a link's discussions are
 * found by its pair. Its words live here, in each language, as messages.ts is
 * at its ceiling.
 */
import type { Locale } from "../domain/i18n.ts";
import { type Pair, samePair } from "../domain/link-notes.ts";
import { threads } from "../domain/threads.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";
import { currentBoard } from "./store.ts";

const WORDS: Record<Locale, { note: string; notes: (open: number) => string }> = {
  en: { note: "Note", notes: (open) => `Notes · ${open}` },
  fr: { note: "Note", notes: (open) => `Notes · ${open}` },
};

/** A link's discussions are told by its pair, as a card's by its id. */
export const pairKey = (link: Pair): string => `${link.src}>${link.dst}`;

/** How many discussions are open on the link. */
export function openOnLink(link: Pair): number {
  const board = currentBoard();
  if (!board) return 0;
  return threads(board).filter((thread) => !thread.resolved && samePair(thread.notes[0]?.link, link)).length;
}

/** Note, and Notes when the link has open discussions. */
export function linkNoteButtons(
  link: Pair,
  act: { write: () => void; show: () => void },
): HTMLButtonElement[] {
  const open = openOnLink(link);
  const words = WORDS[locale];
  return [
    h("button", { type: "button", onclick: act.write }, words.note),
    ...(open > 0 ? [h("button", { type: "button", onclick: act.show }, words.notes(open))] : []),
  ];
}
