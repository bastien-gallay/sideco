/**
 * What a Mermaid diagram drops of a board, said in `%% lossy:` lines at its head (S524, T681, criterion C3):
 * the details of the cards, where the diagram has no room for them, and the hints of the lanes, which no
 * Mermaid diagram draws.
 */
import { type Format, laneHint, lanesOf } from "../formats.ts";
import type { Locale } from "../i18n.ts";
import type { Board } from "../workspace.ts";

/**
 * The `%% lossy:` lines of the board; `keepsDetails` where the diagram writes a card's detail (C4, classes),
 * a class's braces aside, which Mermaid would read as the class's own.
 */
export function lossesOf(board: Board, format: Format, locale: Locale, keepsDetails: boolean): string[] {
  const detailed = keepsDetails ? [] : board.elements.filter((e) => e.detail).map((e) => e.id);
  const braced =
    format.id === "class-diagram"
      ? board.elements.filter((e) => /[{}]/.test(e.detail ?? "")).map((e) => e.id)
      : [];
  const hinted = lanesOf(board).some((lane) => laneHint(format, board, lane, locale)?.trim());
  return [
    ...(detailed.length > 0
      ? [`%% lossy: the details of the cards are not kept: ${detailed.join(", ")}`]
      : []),
    ...(braced.length > 0
      ? [`%% lossy: the braces of these properties are not kept: ${braced.join(", ")}`]
      : []),
    ...(hinted ? ["%% lossy: the hints of the lanes are not kept"] : []),
  ];
}
