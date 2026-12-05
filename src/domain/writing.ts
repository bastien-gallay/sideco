/**
 * Where the human writes in the page (T449), as the page says it and the
 * companion holds it: a reply in a thread, a note, a card's detail or title.
 */

export const WRITING_KINDS = ["reply", "note", "detail", "title"] as const;
export type WritingKind = (typeof WRITING_KINDS)[number];

export interface Writing {
  board: string;
  what: WritingKind;
  /** The thread replied in, the card written on; a note may be on the board alone. */
  on?: string;
  /** The person writing through the public host, by their e-mail (T472); the companion says it, never the page. */
  who?: string;
}

/** One place written at, the same whichever tab writes there. */
export const writingKey = (w: Writing): string => `${w.board}/${w.what}/${w.on ?? ""}`;
