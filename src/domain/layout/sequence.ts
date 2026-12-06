/**
 * SPIKE T503, not to merge: a sequence laid out. Each participant heads a
 * column, its lifeline under it; each message is a row, in the order of the
 * cards, drawn as an arrow from its sender's line to its receiver's; a return
 * is dashed; a message to oneself loops back to the same line.
 */
import type { Board, Element } from "../workspace.ts";
import type { Card, Connector, Scene } from "./scene.ts";

const MARGIN = 24;
/** Between two lifelines: a card and room for a message's name. */
const COLUMN = 220;
const ROW = 44;
const LOOP = 28;

type MakeCard = (e: Element, x: number, y: number, w?: number) => Card;

/** Who sends a message and who receives it: its link in, its link out. */
function endsOf(board: Board, message: string): { from?: string; to?: string } {
  return {
    from: board.edges.find((edge) => edge.dst === message)?.src,
    to: board.edges.find((edge) => edge.src === message)?.dst,
  };
}

export function layoutSequence(board: Board, card: MakeCard): Scene {
  const people = board.elements.filter((e) => e.type === "participant");
  const messages = board.elements.filter((e) => e.type === "message" || e.type === "return");
  const cards = people.map((e, i) => card(e, MARGIN + i * COLUMN, MARGIN));
  const head = Math.max(0, ...cards.map((c) => c.h));
  const top = MARGIN + head + ROW;
  const bottom = top + messages.length * ROW;
  const lineOf = new Map(cards.map((c) => [c.id, c.x + c.w / 2]));
  const lifelines: Connector[] = cards.map((c) => ({
    src: c.id,
    dst: c.id,
    d: `M ${c.x + c.w / 2} ${c.y + c.h} L ${c.x + c.w / 2} ${bottom}`,
    labelX: 0,
    labelY: 0,
    undirected: true,
    dashed: true,
  }));
  const arrows = messages.flatMap((m, k): Connector[] => {
    const { from, to } = endsOf(board, m.id);
    const x1 = from === undefined ? undefined : lineOf.get(from);
    const x2 = to === undefined ? undefined : lineOf.get(to);
    if (x1 === undefined || x2 === undefined || from === undefined || to === undefined) return [];
    const y = top + k * ROW;
    const d = x1 === x2 ? `M ${x1} ${y} h ${LOOP} v ${ROW / 2} h ${-LOOP}` : `M ${x1} ${y} L ${x2} ${y}`;
    const labelX = x1 === x2 ? x1 + LOOP + 8 : (x1 + x2) / 2;
    return [
      {
        src: from,
        dst: to,
        d,
        label: m.label,
        labelX,
        labelY: y - 6,
        ...(m.type === "return" ? { dashed: true as const } : {}),
      },
    ];
  });
  return {
    width: MARGIN * 2 + Math.max(1, people.length) * COLUMN,
    height: bottom + MARGIN,
    bands: [],
    cards,
    connectors: [...lifelines, ...arrows],
  };
}
