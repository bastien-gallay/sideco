/**
 * An impact / effort board in Mermaid (S524, T670): a quadrantChart, each card a point in the cell of its
 * lane, the cells named as the lanes, the axes as the board names them. The lanes are read row after row, as
 * the page lays them: top left, top right, bottom left, bottom right. Mermaid counts its cells from the top
 * right, against the clock. Its lexer reads a word of plain letters only: every name goes between quotes, where
 * anything but a quote and a line break is read, a backtick first aside (Mermaid 11.12).
 */
import { type Format, laneName, lanesOf, planAxis } from "../formats.ts";
import type { Locale } from "../i18n.ts";
import type { Board, Element } from "../workspace.ts";

/** A text on one line. */
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/**
 * A name as Mermaid reads it, accents and marks included: between quotes, without the quotes it cannot read
 * there, and a backtick first turned into an apostrophe, where Mermaid would begin a markdown string.
 */
const quoted = (text: string): string => `"${oneLine(text.replace(/"/g, " ")).replace(/^`/, "'")}"`;

/** Mermaid's number for the cell of each lane, the lanes read row after row. */
const CELLS = [2, 1, 3, 4] as const;

/** The cell's corner nearest the origin, low effort and low impact, for each of the four lanes. */
const CORNERS = [
  [0, 0.5],
  [0.5, 0.5],
  [0, 0],
  [0.5, 0],
] as const;

/** Where the k-th of n cards of a cell stands in it: on a small grid of its own, away from the edges. */
function spot(k: number, n: number, [x0, y0]: readonly [number, number]): [number, number] {
  const across = Math.ceil(Math.sqrt(n));
  const down = Math.ceil(n / across);
  const round = (v: number) => Math.round(v * 1000) / 1000;
  // The first card at the cell's top left, as a reader goes.
  return [
    round(x0 + (((k % across) + 0.5) / across) * 0.5),
    round(y0 + 0.5 - ((Math.floor(k / across) + 0.5) / down) * 0.5),
  ];
}

/** The quadrantChart of the board, `named` saying a card. */
export function quadrantChart(
  board: Board,
  format: Format,
  locale: Locale,
  named: (e: Element) => string,
): string[] {
  const lanes = lanesOf(board);
  const axis = (which: "x" | "y"): string => {
    const said = planAxis(format, board, which, locale);
    const name = said?.label ?? "";
    // An end as the language says it: « Impact faible », "low Impact".
    const end = (word = ""): string => quoted(locale === "fr" ? `${name} ${word}` : `${word} ${name}`);
    return `  ${which}-axis ${end(said?.low)} --> ${end(said?.high)}`;
  };
  // Four lanes, the workshop's: a lane past them, which it cannot have, would have no cell and is left out.
  const four = lanes.slice(0, CELLS.length);
  const cells = four.map(
    (lane, i) => [CELLS[i] ?? 0, quoted(laneName(format, board, lane, locale))] as const,
  );
  const points = four.flatMap((lane, i) => {
    const here = board.elements.filter((e) => e.lane === lane);
    return here.map((e, k) => [e, spot(k, here.length, CORNERS[i] ?? [0, 0])] as const);
  });
  // Points in the board's order, so that the file reads as the board was filled.
  const order = new Map(board.elements.map((e, i) => [e, i]));
  points.sort(([a], [b]) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  return [
    "quadrantChart",
    `  title ${oneLine(board.title)}`,
    axis("x"),
    axis("y"),
    ...cells.sort(([a], [b]) => a - b).map(([cell, name]) => `  quadrant-${cell} ${name}`),
    ...points.map(([e, [x, y]]) => `  ${quoted(named(e))}: [${x}, ${y}]`),
  ];
}
