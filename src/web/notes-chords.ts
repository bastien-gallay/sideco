/**
 * The keys of the Notes tab said where they are used (S531, T706): Alt+Enter, which answers a thread and resolves
 * it from its answer (T658), on the button it presses and in the answer before a word is written; and the keys of
 * a thread (S521) in a few words at the tab's foot, as the keys sheet of a kanban has no room left at 1440 by 900.
 * Their words live here, as messages.ts is at its ceiling.
 */
import type { Locale } from "../domain/i18n.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";

const MAC = /Mac|iPhone|iPad/.test(navigator.platform);

/** Alt+Enter as the reader's keyboard writes it, short, as the keys sheet does: it must fit the answer's placeholder. */
const CHORD = MAC ? "⌥↵" : "Alt + ↵";
const SHIFT_R = MAC ? "⇧R" : locale === "fr" ? "Maj + R" : "Shift + R";

const WORDS: Record<
  Locale,
  { plain: string; placeholder: string; inReply: string; keys: [string, string][] }
> = {
  en: {
    plain: "Reply…",
    placeholder: `Reply… ${CHORD} resolves`,
    inReply: `${CHORD} in the reply`,
    keys: [
      ["↓ ↑", "thread to thread"],
      ["R", "reply"],
      [SHIFT_R, "resolve"],
      ["Esc", "its card"],
      [CHORD, "in a reply: reply and resolve"],
    ],
  },
  fr: {
    plain: "Répondre…",
    placeholder: `Répondre… ${CHORD} résout`,
    inReply: `${CHORD} dans la réponse`,
    keys: [
      ["↓ ↑", "de fil en fil"],
      ["R", "répondre"],
      [SHIFT_R, "résoudre"],
      ["Échap", "sa carte"],
      [CHORD, "dans une réponse : répondre et résoudre"],
    ],
  },
};

/**
 * What the answer says before a word is written: how to answer, and, where the keys of the Notes tab work, the
 * chord that resolves too. A card's sheet and a thread closed while answered have no such keys.
 */
export const answerPlaceholder = (keyed: boolean): string => WORDS[locale][keyed ? "placeholder" : "plain"];

/** The button that resolves, named with the chord that presses it from the answer, not from the button. */
export const withChord = (label: string): string => `${label} — ${WORDS[locale].inReply}`;

/** The keys of a thread, from its line or any of its buttons, and the chord of its answer: one short paragraph. */
export const notesKeys = (): HTMLElement =>
  h(
    "p",
    { class: "hint notes-keys" },
    ...WORDS[locale].keys.flatMap(([key, does], i) => [i > 0 && " · ", h("kbd", {}, key), ` ${does}`]),
  );
