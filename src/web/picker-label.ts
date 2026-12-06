/**
 * How many open notes a board holds, in the reader's words: on its tile of the
 * home page (T90), and in the board picker (T515), the board's own notes counted
 * with its cards'. Apart from boards.ts, which needs a document, so a test reads it.
 */
import type { Locale } from "../domain/i18n.ts";

const NOTES: Record<Locale, (n: number) => string> = {
  en: (n) => `${n} open ${n === 1 ? "note" : "notes"}`,
  fr: (n) => `${n} ${n === 1 ? "note ouverte" : "notes ouvertes"}`,
};

/** `n` open notes, said in `locale`. */
export const openNotes = (n: number, locale: Locale): string => NOTES[locale](n);

/** A board as the picker names it (T515): its title, and how many open notes wait on it, when some do. */
export const pickerLabel = (title: string, notes: number, locale: Locale): string =>
  notes > 0 ? `${title} · ${openNotes(notes, locale)}` : title;
