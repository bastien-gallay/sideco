/** Who a page line names, for its reader (T472, T474). */

import type { Actor } from "../domain/events.ts";
import type { Locale } from "../domain/i18n.ts";
import { personOf } from "../domain/person.ts";
import { whoseTrail } from "../domain/undo.ts";
import type { Reader } from "./reader.ts";

/** Claude, Sideco, the reader as "you", and the owner seen by a guest who has no name for them. */
export type Names = Readonly<Record<Actor | "owner", string>>;

/** Who does, at the head of a line: "You add", "Claude adds", "ami adds" (T474). */
export const DOES: Readonly<Record<Locale, Names>> = {
  en: { human: "You", agent: "Claude", system: "Sideco", owner: "The owner" },
  fr: { human: "Tu", agent: "Claude", system: "Sideco", owner: "Le propriétaire" },
};

/** Who did it, after "by": "changed since by you", "par toi" (T474). */
export const BY: Readonly<Record<Locale, Names>> = {
  en: { ...DOES.en, human: "you", owner: "the owner" },
  fr: { ...DOES.fr, human: "toi", owner: "le propriétaire" },
};

/**
 * Who made a gesture or wrote a note, for this reader: "you" for their own
 * (T474), a person by name (T472), the owner by theirs to a guest, Claude or
 * Sideco. `unnamed`: the owner, said by `names.owner`.
 */
export function nameOf(
  actor: Actor,
  author: string | undefined,
  names: Names,
  reader: Reader,
): { you: boolean; who: string; unnamed?: true } {
  const you =
    whoseTrail({ actor, author }) === reader.trail || (reader.owns === true && actor === "human" && !author);
  if (you || actor !== "human") return { you, who: names[actor] };
  if (author) return { you, who: personOf(author) };
  return reader.owner ? { you, who: reader.owner } : { you, who: names.owner, unnamed: true };
}
