/**
 * What waits for the owner, as a guest reads it (T477): the turn Claude hands
 * back and a note that awaits an answer are the owner's, not the guest's. Apart
 * from messages.ts, which is at its ceiling; pure, so a test reads it.
 */
import type { Locale } from "../domain/i18n.ts";
import { DOES, nameOf } from "./person.ts";
import type { Reader } from "./reader.ts";

const WORDS: Record<
  Locale,
  { turn: (owner: string, unnamed: boolean) => string; awaits: (owner: string, unnamed: boolean) => string }
> = {
  en: {
    turn: (owner, unnamed) => (unnamed ? "The owner's turn" : `${owner}'s turn`),
    awaits: (owner, unnamed) => (unnamed ? "Awaits the owner's answer" : `Awaits ${owner}'s answer`),
  },
  fr: {
    turn: (owner, unnamed) => (unnamed ? "Au tour du propriétaire" : `Au tour de ${owner}`),
    awaits: (owner, unnamed) =>
      unnamed ? "Attend la réponse du propriétaire" : `Attend la réponse de ${owner}`,
  },
};

/** The owner's words for this reader: theirs when they are the owner, else said of the owner by name. */
function owners(locale: Locale, reader: Reader, yours: string, say: "turn" | "awaits"): string {
  const { you, who, unnamed } = nameOf("human", undefined, DOES[locale], reader);
  return you ? yours : WORDS[locale][say](who, unnamed === true);
}

/** "Your turn", or, to a guest, the owner's. */
export const turnFor = (locale: Locale, reader: Reader, yours: string): string =>
  owners(locale, reader, yours, "turn");

/** "Awaits your answer", or, to a guest, the owner's. */
export const awaitsFor = (locale: Locale, reader: Reader, yours: string): string =>
  owners(locale, reader, yours, "awaits");
