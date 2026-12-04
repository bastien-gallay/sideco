/**
 * What a thread closed while its answer is typed says (T448), in each language:
 * apart from messages.ts, which is at its ceiling.
 */
import type { Locale } from "../domain/i18n.ts";

export const HELD_WORDS: Record<Locale, { closedWhileTyping: string }> = {
  en: { closedWhileTyping: "Closed while you were typing: sending your answer opens it again." },
  fr: { closedWhileTyping: "Fermé pendant ta saisie : envoyer ta réponse le rouvre." },
};
