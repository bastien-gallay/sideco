/**
 * An impact / effort board in Mermaid (S524, T670): a quadrantChart, each card a point in the cell of its
 * lane, the cells named as the lanes, the axes as the board names them. The lanes are read row after row, as
 * the page lays them: top left, top right, bottom left, bottom right. Mermaid counts its cells from the top
 * right, against the clock. Its lexer reads a word of plain letters only: every name goes between quotes, where
 * anything but a quote and a line break is read (Mermaid 11.12).
 */
import { type Format, laneName, lanesOf, planAxis } from "../formats.ts";
import type { Locale } from "../i18n.ts";
import type { Board, Element } from "../workspace.ts";

/** A text on one line, without the quotes Mermaid cannot read inside a name. */
const flat = (text: string): string =>
  text
    .replace(/["\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** A name as Mermaid reads it, accents and marks included: between quotes. */
const quoted = (text: string): string => `"${flat(text)}"`;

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
  const round = (v: number) => Math.round(v * 100) / 100;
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
    return `  ${which}-axis ${quoted(`${said?.low ?? ""} ${name}`)} --> ${quoted(`${said?.high ?? ""} ${name}`)}`;
  };
  const cells = lanes.map(
    (lane, i) => [CELLS[i] ?? 0, quoted(laneName(format, board, lane, locale))] as const,
  );
  const points = lanes.flatMap((lane, i) => {
    const here = board.elements.filter((e) => e.lane === lane);
    return here.map((e, k) => [e, spot(k, here.length, CORNERS[i] ?? [0, 0])] as const);
  });
  // Points in the board's order, so that the file reads as the board was filled.
  const order = new Map(board.elements.map((e, i) => [e, i]));
  points.sort(([a], [b]) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  return [
    "quadrantChart",
    `  title ${flat(board.title)}`,
    axis("x"),
    axis("y"),
    ...cells.sort(([a], [b]) => a - b).map(([cell, name]) => `  quadrant-${cell} ${name}`),
    ...points.map(([e, [x, y]]) => `  ${quoted(named(e))}: [${x}, ${y}]`),
  ];
}
