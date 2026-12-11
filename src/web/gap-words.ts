/** What the sheet of keys and gestures says of the "+" between two cards (T700), on a board of stacks. */
import type { Locale } from "../domain/i18n.ts";

export const GAP_HELP: Record<Locale, [string, string]> = {
  en: ["+ between two cards", "Insert a card of the kind above there; or Alt + ↓ on that card"],
  fr: ["+ entre deux cartes", "Y insérer une carte du type du dessus ; ou Alt + ↓ sur cette carte"],
};

/** Said on a board whose cards stand in stacks: not on a diagram, nor on a grid. */
export const gapHelp = (how: string, locale: Locale): [string, string][] =>
  how === "graph" || how === "grid" ? [] : [GAP_HELP[locale]];

/** The gestures of the mouse, the "+" between two cards said after the first (dragging a card). */
export const withGapHelp = (list: [string, string][], how: string, locale: Locale): [string, string][] => [
  ...list.slice(0, 1),
  ...gapHelp(how, locale),
  ...list.slice(1),
];
