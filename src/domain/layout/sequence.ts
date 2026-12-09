/**
 * A sequence laid out (S371, from the spike T503): each participant heads a column, its lifeline under it; each
 * message is a row, in the order of the cards, drawn as an arrow from its sender's line to its receiver's, dashed
 * for a return; a message to oneself loops back to its own line. A message's name is written between its two
 * lines, cut to the arrow, on a ground of its own: the line it crosses does not strike it through (N413).
 */
import type { Format } from "../formats.ts";
import type { Board, Element } from "../workspace.ts";
import type { Card, Connector, Scene } from "./scene.ts";

const MARGIN = 24;
/** From one lifeline to the next: a card, and room for a message's name. */
const COLUMN = 220;
/** A row: a message's name on two lines at most, above its arrow. */
const ROW = 44;
const LOOP = 28;
/** How far a loop goes down before it comes back to its line. */
const LOOP_H = ROW / 2;
/** From a lifeline to the name written beside it. */
const PAD = 8;
/** Above the arrow, the baseline of the name's last line. */
const OVER = 6;

type MakeCard = (e: Element, x: number, y: number, w?: number) => Card;

/**
 * Who sends a message and who receives it: of its links in, the one from a participant; of its links out, the
 * one to a participant. A link to another card, a message, is not an end.
 */
function endsOf(
  board: Board,
  message: string,
  isLine: (id: string) => boolean,
): { from?: string; to?: string } {
  return {
    from: board.edges.find((edge) => edge.dst === message && isLine(edge.src))?.src,
    to: board.edges.find((edge) => edge.src === message && isLine(edge.dst))?.dst,
  };
}

/** One message's arrow at height y, between the lifelines at x1 and x2, the same one for a loop. */
function arrow(m: Element, ends: { from: string; to: string }, x1: number, x2: number, y: number): Connector {
  const loop = x1 === x2;
  const left = loop ? x1 + LOOP : Math.min(x1, x2);
  const width = loop ? COLUMN - LOOP : Math.abs(x2 - x1);
  return {
    src: ends.from,
    dst: ends.to,
    message: m.id,
    d: loop ? `M ${x1} ${y} h ${LOOP} v ${LOOP_H} h ${-LOOP}` : `M ${x1} ${y} L ${x2} ${y}`,
    label: m.label,
    labelX: left + PAD,
    labelY: y - OVER,
    labelWidth: width - 2 * PAD,
  };
}

/** The arrows, row under row from `top`: a loop's row is the taller by its loop, so the next name clears it. */
function arrowsOf(board: Board, format: Format, lineOf: ReadonlyMap<string, number>, top: number) {
  const drawn = new Map(format.types.flatMap((t) => (t.arrow ? [[t.id, t.arrow] as const] : [])));
  const arrows: Connector[] = [];
  let y = top;
  for (const m of board.elements.filter((e) => drawn.has(e.type))) {
    const { from, to } = endsOf(board, m.id, (id) => lineOf.has(id));
    const [x1, x2] = [lineOf.get(from ?? ""), lineOf.get(to ?? "")];
    if (from === undefined || to === undefined || x1 === undefined || x2 === undefined) continue;
    const drawnAs = arrow(m, { from, to }, x1, x2, y);
    arrows.push(drawn.get(m.type) === "dashed" ? { ...drawnAs, dashed: true } : drawnAs);
    y += x1 === x2 ? ROW + LOOP_H : ROW;
  }
  return { arrows, bottom: y };
}

export function layoutSequence(board: Board, format: Format, card: MakeCard): Scene {
  const people = board.elements.filter((e) => !format.types.some((t) => t.id === e.type && t.arrow));
  const cards = people.map((e, i) => card(e, MARGIN + i * COLUMN, MARGIN));
  const lineOf = new Map(cards.map((c) => [c.id, c.x + c.w / 2]));
  const top = MARGIN + Math.max(0, ...cards.map((c) => c.h)) + ROW;
  const { arrows, bottom } = arrowsOf(board, format, lineOf, top);
  // Drawn first, the lifelines lie under the arrows and under the grounds of their names.
  const lifelines: Connector[] = cards.map((c) => {
    const x = lineOf.get(c.id) ?? 0;
    return {
      src: c.id,
      dst: c.id,
      d: `M ${x} ${c.y + c.h} L ${x} ${bottom}`,
      labelX: 0,
      labelY: 0,
      undirected: true,
      dashed: true,
    };
  });
  // A loop on the last line writes its name past it: the scene holds that name too.
  const reach = Math.max(0, ...arrows.map((a) => a.labelX + (a.labelWidth ?? 0) + MARGIN));
  return {
    width: Math.max(MARGIN * 2 + Math.max(1, people.length) * COLUMN, reach),
    height: bottom + MARGIN,
    bands: [],
    cards,
    connectors: [...lifelines, ...arrows],
  };
}
