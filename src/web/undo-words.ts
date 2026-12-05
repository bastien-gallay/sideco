/**
 * What the question before an Undo says (B8), in each language: apart from undo-ask.ts, which needs the
 * page, so that a test reads them, and apart from messages.ts, which is at its ceiling. It names who
 * changed the gesture since: Claude, or a person sharing the board (T477).
 */
import type { Locale } from "../domain/i18n.ts";
import type { Who } from "../domain/undo.ts";
import { DOES, nameOf } from "./person.ts";
import type { Reader } from "./reader.ts";

interface Words {
  /** Their change, as a sentence says it: "Claude's", "de Claude"; the owner unnamed has their own. */
  of: (who: string, unnamed: boolean) => string;
  question: (who: string) => string;
  consequence: (of: string) => string;
  gone: (who: string) => string;
  keep: (of: string) => string;
  anyway: string;
}

export const WORDS: Record<Locale, Words> = {
  en: {
    of: (who, unnamed) => (unnamed ? "the owner's" : `${who}'s`),
    question: (who) => `${who} changed it since. Undo anyway?`,
    consequence: (of) =>
      `Undoing anyway overwrites ${of} change. Keeping it takes your change off the Undo list.`,
    gone: (who) =>
      `${who} removed what your change touched: it can no longer be undone, and leaves the Undo list.`,
    keep: (of) => `Keep ${of} change`,
    anyway: "Undo anyway",
  },
  fr: {
    of: (who, unnamed) => (unnamed ? "du propriétaire" : `de ${who}`),
    question: (who) => `${who} l'a changé depuis. Annuler quand même ?`,
    consequence: (of) =>
      `Annuler quand même efface le changement ${of}. Le garder retire ton changement de la liste d'annulation.`,
    gone: (who) =>
      `${who} a retiré ce que ton changement touchait : il ne peut plus être annulé et quitte la liste d'annulation.`,
    keep: (of) => `Garder le changement ${of}`,
    anyway: "Annuler quand même",
  },
};

/** The question's words for one gesture, its change since by `blocked`; none named, Claude's. */
export function askWords(
  locale: Locale,
  blocked: Who | undefined,
  reader: Reader,
): { question: string; consequence: string; gone: string; keep: string; anyway: string } {
  const w = WORDS[locale];
  const { who, unnamed } = nameOf(blocked?.actor ?? "agent", blocked?.author, DOES[locale], reader);
  const of = w.of(who, unnamed === true);
  return {
    question: w.question(who),
    consequence: w.consequence(of),
    gone: w.gone(who),
    keep: w.keep(of),
    anyway: w.anyway,
  };
}
