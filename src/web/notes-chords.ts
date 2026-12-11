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

/** Alt+Enter as the reader's keyboard writes it. */
const CHORD = MAC ? "⌥↵" : locale === "fr" ? "Alt + Entrée" : "Alt + Enter";
const SHIFT_R = MAC ? "⇧R" : locale === "fr" ? "Maj + R" : "Shift + R";

const WORDS: Record<Locale, { placeholder: string; keys: [string, string][] }> = {
  en: {
    placeholder: `Reply… ${CHORD} resolves too`,
    keys: [
      ["↓ ↑", "thread to thread"],
      ["R", "reply"],
      [SHIFT_R, "resolve"],
      ["Esc", "its card"],
      [CHORD, "in a reply: reply and resolve"],
    ],
  },
  fr: {
    placeholder: `Répondre… ${CHORD} résout aussi`,
    keys: [
      ["↓ ↑", "de fil en fil"],
      ["R", "répondre"],
      [SHIFT_R, "résoudre"],
      ["Échap", "sa carte"],
      [CHORD, "dans une réponse : répondre et résoudre"],
    ],
  },
};

/** What the answer says before a word is written: how to answer, and the chord that resolves too. */
export const answerPlaceholder = WORDS[locale].placeholder;

/** The button that resolves, named with its chord: what it says, then the keys that press it from the answer. */
export const withChord = (label: string): string => `${label} (${CHORD})`;

/** The keys of a thread, from its line or any of its buttons, and the chord of its answer: one short paragraph. */
export const notesKeys = (): HTMLElement =>
  h(
    "p",
    { class: "hint notes-keys" },
    ...WORDS[locale].keys.flatMap(([key, does], i) => [i > 0 && " · ", h("kbd", {}, key), ` ${does}`]),
  );
