/**
 * A retro's piles in the text exports (S524, T669): each said in one line, its top first, then the cards under
 * it, as the page shows them. Mermaid, which has no pile, says each one lost (mermaid.ts).
 */

import { type Locale, WORDS } from "../i18n.ts";
import { pilesOf } from "../layout/piles.ts";
import type { Board, Element } from "../workspace.ts";
import { labelSaid } from "./mermaid.ts";

/** Each pile of the board in one line: `Q2 La CI, on top of Q1 Les tests, Q3 Les revues`. */
export function pilesSaid(board: Board, locale: Locale): string[] {
  const named = (e: Element): string => `${e.id} ${labelSaid(board, e)}`;
  return pilesOf(board).map(([top, ...under]) =>
    top ? `${named(top)}, ${WORDS[locale].onTopOf} ${under.map(named).join(", ")}` : "",
  );
}
