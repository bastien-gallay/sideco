/**
 * What the question before an Undo says (B8), in each language: apart from undo-ask.ts, which needs the
 * page, so that a test reads them, and apart from messages.ts, which is at its ceiling.
 */
import type { Locale } from "../domain/i18n.ts";

interface Words {
  question: string;
  consequence: string;
  gone: string;
  keep: string;
  anyway: string;
}

export const WORDS: Record<Locale, Words> = {
  en: {
    question: "Claude changed it since. Undo anyway?",
    consequence:
      "Undoing anyway overwrites Claude's change. Keeping it takes your gesture off the Undo list.",
    gone: "Claude removed what your gesture changed: it can no longer be undone, and leaves the Undo list.",
    keep: "Keep Claude's change",
    anyway: "Undo anyway",
  },
  fr: {
    question: "Claude l'a changé depuis. Annuler quand même ?",
    consequence:
      "Annuler quand même efface le changement de Claude. Le garder retire ton geste de la liste d'annulation.",
    gone: "Claude a retiré ce que ton geste avait changé : il ne peut plus être annulé et quitte la liste d'annulation.",
    keep: "Garder le changement de Claude",
    anyway: "Annuler quand même",
  },
};
