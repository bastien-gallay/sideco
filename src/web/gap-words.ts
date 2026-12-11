/** What the sheet of keys and gestures says of the "+" between two cards (T700), on a board of stacks. */
import type { Locale } from "../domain/i18n.ts";

export const GAP_HELP: Record<Locale, [string, string]> = {
  en: ["+ between two cards", "Insert one of the kind above, as Alt + ↓"],
  fr: ["+ entre deux cartes", "Y en insérer une du type du dessus, comme Alt + ↓"],
};

/**
 * Said on a board whose cards stand in stacks: not on a diagram, nor on a grid; nor on a kanban, whose sheet holds
 * no line more at 1440 by 900 in French (T318), and already says Alt and an arrow adds a card of its kind there.
 */
export const gapHelp = (how: string, locale: Locale): [string, string][] =>
  how === "graph" || how === "grid" || how === "kanban" ? [] : [GAP_HELP[locale]];

/** The gestures of the mouse, the "+" between two cards said after the first (dragging a card). */
export const withGapHelp = (list: [string, string][], how: string, locale: Locale): [string, string][] => [
  ...list.slice(0, 1),
  ...gapHelp(how, locale),
  ...list.slice(1),
];
