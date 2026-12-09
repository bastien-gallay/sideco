/**
 * A sequence laid out (S371, from the spike T503): each participant heads a column, its lifeline under it; each
 * message is a row, in the order of the cards: a card of the scene drawn as an arrow from its sender's line
 * to its receiver's (T585), dashed for a return; a message to oneself loops back to its own line. A message's name is written between its two
 * lines, cut to the arrow, on a ground of its own: the line it crosses does not strike it through (N413).
 */
import { drawnAsArrow, type Format, findType } from "../formats.ts";
import type { Board, Element } from "../workspace.ts";
import type { Card, Connector, Scene, Target } from "./scene.ts";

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

/** Above the arrow, room for its name; under it, a band that takes the pointer as well. */
const BELOW = 8;
const ABOVE = ROW - BELOW;

/**
 * One message's card: the row of its arrow at height y, between the lifelines at x1 and x2; a loop takes a row
 * and its loop.
 */
interface Row {
  from: string;
  to: string;
  x1: number;
  x2: number;
  y: number;
  dashed: boolean;
}

function messageCard(m: Element, card: MakeCard, { from, to, x1, x2, y, dashed }: Row): Card {
  const loop = x1 === x2;
  const left = Math.min(x1, x2);
  const width = loop ? COLUMN : Math.abs(x2 - x1);
  const top = y - ABOVE;
  const d = loop
    ? `M 0 ${ABOVE} H ${LOOP} V ${ABOVE + LOOP_H} H 0`
    : x1 < x2
      ? `M 0 ${ABOVE} L ${width} ${ABOVE}`
      : `M ${width} ${ABOVE} L 0 ${ABOVE}`;
  const start = loop ? LOOP : 0;
  const arrow = {
    from,
    to,
    d,
    ...(dashed ? { dashed: true as const } : {}),
    nameX: start + PAD,
    nameY: ABOVE - OVER,
    nameWidth: width - start - 2 * PAD,
  };
  return { ...card(m, left, top, width), h: ABOVE + BELOW + (loop ? LOOP_H : 0), arrow };
}

/** A message as a sequence says it: its card, its sender and its receiver, dashed for a return. */
export interface SaidMessage {
  message: Element;
  from: string;
  to: string;
  dashed: boolean;
}

/** The participants of a sequence, in the order of their columns: every card not drawn as an arrow. */
export const participantsOf = (board: Board, format: Format): Element[] =>
  board.elements.filter((e) => !drawnAsArrow(format, e.type));

/**
 * The messages in the order of their rows, `said`; `lost`, those without both ends, a participant each, which no
 * row draws.
 */
export function messagesInOrder(board: Board, format: Format): { said: SaidMessage[]; lost: Element[] } {
  const lines = new Set(participantsOf(board, format).map((e) => e.id));
  const [said, lost]: [SaidMessage[], Element[]] = [[], []];
  for (const message of board.elements) {
    const drawn = findType(format, message.type)?.arrow;
    if (!drawn) continue;
    const { from, to } = endsOf(board, message.id, (id) => lines.has(id));
    if (from === undefined || to === undefined) lost.push(message);
    else said.push({ message, from, to, dashed: drawn === "dashed" });
  }
  return { said, lost };
}

/** The messages' cards, row under row from `top`: a loop's row is the taller by its loop, so the next name clears it. */
function messagesOf(
  board: Board,
  format: Format,
  card: MakeCard,
  lineOf: ReadonlyMap<string, number>,
  top: number,
) {
  const messages: Card[] = [];
  let y = top;
  for (const { message, from, to, dashed } of messagesInOrder(board, format).said) {
    const [x1, x2] = [lineOf.get(from), lineOf.get(to)];
    if (x1 === undefined || x2 === undefined) continue;
    messages.push(messageCard(message, card, { from, to, x1, x2, y, dashed }));
    y += x1 === x2 ? ROW + LOOP_H : ROW;
  }
  return { messages, bottom: y };
}

export function layoutSequence(board: Board, format: Format, card: MakeCard): Scene {
  const people = participantsOf(board, format);
  const cards = people.map((e, i) => card(e, MARGIN + i * COLUMN, MARGIN));
  const lineOf = new Map(cards.map((c) => [c.id, c.x + c.w / 2]));
  const top = MARGIN + Math.max(0, ...cards.map((c) => c.h)) + ROW;
  const { messages, bottom } = messagesOf(board, format, card, lineOf, top);
  // The lifelines are links: drawn under every card, the messages' arrows and the grounds of their names included.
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
  const reach = Math.max(0, ...messages.map((m) => m.x + m.w + MARGIN));
  return {
    width: Math.max(MARGIN * 2 + Math.max(1, people.length) * COLUMN, reach),
    height: bottom + MARGIN,
    bands: [],
    cards: [...cards, ...messages],
    connectors: lifelines,
  };
}

/**
 * Where a card let go lands (T598): a message above the middle of another's row goes before it, a participant left
 * of another's middle, before it; past the last, at the end.
 */
export function locateInSequence(scene: Scene, x: number, y: number, moving: string): Target {
  const held = scene.cards.find((c) => c.id === moving);
  if (!held) return { kind: "none" };
  const peers = scene.cards.filter((c) => c !== held && !c.arrow === !held.arrow);
  const before = held.arrow ? peers.find((c) => y < c.y + c.h / 2) : peers.find((c) => x < c.x + c.w / 2);
  return { kind: "order", before: before?.id };
}
