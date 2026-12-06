/**
 * The links of a graph layout: down from card to card, in a lane right of the
 * boxes when they climb back or would cross one, beside the link they answer,
 * and from one column of a folded flow to the next.
 */
import { kindOf } from "../model.ts";
import type { Board } from "../workspace.ts";
import { nameWidth } from "./connector-labels.ts";
import { type Card, type Connector, r } from "./scene.ts";

const GAP_Y = 64;
/** Between the layers of relations: room for their names, two lines each, beside one another. */
const RELATION_GAP_Y = 112;
export const gapOf = (relations: boolean): number => (relations ? RELATION_GAP_Y : GAP_Y);
export const LANE = 16;
export const STUB = 4;
const LABEL_GAP = 4;
export const CLEARANCE = 6;
/** Between a link and the one that answers it, drawn side by side. */
const PAIR = 12;
/** From a rail down to a name's baseline: the text clears the rail and the arrow's head. */
export const LABEL_BELOW_RAIL = 16;

export const key = (a: string, b: string): string => `${a}>${b}`;

/**
 * Two links that meet, as they are drawn here: the first's arrow let go, the second carried on from
 * where it starts, along the first's last leg, down or across.
 */
export function carryOn(a: string, b: string): string {
  const [x, y] = firstPoint(b);
  const rest = b.replace(/^M\S+ \S+/, "");
  return / H-?[\d.]+$/.test(a)
    ? `${a.replace(/ H-?[\d.]+$/, "")} H${x}${rest}`
    : `${a.replace(/ V-?[\d.]+$/, "")} V${y}${rest}`;
}

/** Where a path drawn here starts. */
export function firstPoint(d: string): [number, number] {
  const [, x, y] = d.match(/^M(-?[\d.]+) (-?[\d.]+)/) ?? [];
  return [Number(x ?? 0), Number(y ?? 0)];
}

/** Where a path drawn here ends: M, H and V, absolute. */
export function lastPoint(d: string): [number, number] {
  let [x, y] = firstPoint(d);
  for (const [, cmd, at] of d.matchAll(/ ([HV])(-?[\d.]+)/g)) {
    if (cmd === "H") x = Number(at);
    else y = Number(at);
  }
  return [x, y];
}

/** The links of one column; a loop, or a link that would cross a box, in a lane to its right. */
export function route(
  edges: Board["edges"],
  cards: Map<string, Card>,
  rank: Map<string, number>,
  back: Set<string>,
  relations: boolean,
): { connectors: Connector[]; reach: number } {
  const all = [...cards.values()];
  const right = Math.max(...all.map((c) => c.x + c.w));
  const gap = gapOf(relations);
  const connectors: Connector[] = [];
  let lanes = 0;
  let reach = right;

  for (const edge of edges) {
    const s = cards.get(edge.src);
    const t = cards.get(edge.dst);
    if (!s || !t) continue;
    const label = edge.label ?? "";
    const from = rank.get(edge.src) ?? 0;
    const to = rank.get(edge.dst) ?? 0;
    const loop = back.has(key(edge.src, edge.dst));
    let d: string;
    let labelAt: Spot;
    if (loop && relations && from - to === 1 && answers(edge, edges)) {
      [d, labelAt] = answer(s, t, gap, label);
    } else if (loop || blocks(all, rank, [from, to], t)) {
      lanes += 1;
      [d, labelAt] = aside(loop, s, t, right + LANE * lanes, gap);
    } else {
      [d, labelAt] = straight(edge, edges, back, s, t, gap);
    }
    // A long name runs past the boxes: the scene widens to keep it whole.
    if (label) reach = Math.max(reach, labelAt[0] + nameWidth(label));
    connectors.push({
      src: edge.src,
      dst: edge.dst,
      d,
      label: edge.label,
      labelX: r(labelAt[0]),
      labelY: r(labelAt[1]),
      ...kindOf(edge),
    });
  }
  return { connectors, reach };
}

type Spot = [number, number];

/**
 * A link in a lane right of every box: a loop, from the side of its card to the side of the
 * one it climbs back to; or a link down that would cross a box, from the foot of its card to
 * the top of the other.
 */
function aside(loop: boolean, s: Card, t: Card, lane: number, gap: number): [string, Spot] {
  if (loop) {
    const sy = Math.round(s.y + s.h / 2);
    const ty = Math.round(t.y + t.h / 2);
    return [
      `M${r(s.x + s.w)} ${sy} H${lane} V${ty} H${r(t.x + t.w + STUB)}`,
      [lane + LABEL_GAP, (sy + ty) / 2],
    ];
  }
  const sx = Math.round(s.x + s.w / 2);
  const tx = Math.round(t.x + t.w / 2);
  const y1 = Math.round(s.y + s.h);
  const rail = Math.round(y1 + gap / 2);
  const low = Math.round(t.y - gap / 2);
  return [
    `M${sx} ${y1} V${rail} H${lane} V${low} H${tx} V${Math.round(t.y - STUB)}`,
    [lane + LABEL_GAP, (rail + low) / 2],
  ];
}

/**
 * The answer to a link one layer down, beside it: shifted away from where that link turns,
 * its rail just under the other one's, the pair never crosses.
 */
function answer(s: Card, t: Card, gap: number, label: string): [string, Spot] {
  const sx = Math.round(s.x + s.w / 2);
  const tx = Math.round(t.x + t.w / 2);
  const turn = Math.sign(sx - tx) || 1;
  const up = sx - turn * PAIR;
  const into = tx - turn * PAIR;
  const mid = Math.round(t.y + t.h + gap / 2 + PAIR);
  const d = `M${up} ${Math.round(s.y)} V${mid} H${into} V${Math.round(t.y + t.h + STUB)}`;
  return [d, [turn > 0 ? up - CLEARANCE - nameWidth(label) : up + CLEARANCE, Math.round(s.y - LABEL_GAP)]];
}

/**
 * A link straight down, named beside the leg only it draws. The last one, as the
 * first is shared by the branches of a decision; the first one when other links come into
 * the same card, since they all draw its last leg; under the rail when both legs are shared.
 */
function straight(
  edge: Board["edges"][number],
  edges: Board["edges"],
  back: Set<string>,
  s: Card,
  t: Card,
  gap: number,
): [string, Spot] {
  const sx = Math.round(s.x + s.w / 2);
  const tx = Math.round(t.x + t.w / 2);
  const y1 = Math.round(s.y + s.h);
  const y2 = Math.round(t.y - STUB);
  const rail = Math.round(y1 + gap / 2);
  const d = sx === tx ? `M${sx} ${y1} V${y2}` : `M${sx} ${y1} V${rail} H${tx} V${y2}`;
  const sharing = (o: Board["edges"][number]): boolean => o !== edge && !back.has(key(o.src, o.dst));
  const merges = sx !== tx && edges.some((o) => sharing(o) && o.dst === edge.dst && o.src !== edge.src);
  const branches = edges.some((o) => sharing(o) && o.src === edge.src && o.dst !== edge.dst);
  if (merges && branches) return [d, [Math.min(sx, tx) + CLEARANCE, rail + LABEL_BELOW_RAIL]];
  if (merges) return [d, [sx + CLEARANCE, y1 + LABEL_BELOW_RAIL]];
  return [d, [tx + CLEARANCE, rail + LABEL_BELOW_RAIL]];
}

/** Whether a link down from layer `from` to `to` would cross a box of the layers between, at the top of `t`. */
function blocks(
  all: readonly Card[],
  rank: Map<string, number>,
  [from, to]: readonly [number, number],
  t: Card,
): boolean {
  const tx = Math.round(t.x + t.w / 2);
  return all.some((c) => {
    const level = rank.get(c.id) ?? 0;
    return level > from && level < to && tx >= c.x - CLEARANCE && tx <= c.x + c.w + CLEARANCE;
  });
}

/** A link that goes back along one coming down: the other half of a call. */
function answers(edge: Board["edges"][number], edges: Board["edges"]): boolean {
  return edges.some((e) => e.src === edge.dst && e.dst === edge.src);
}

/**
 * The arrow from a column to the next: down under its card, right into the
 * gutter, up it to the top, and down onto the first card of the next column.
 */
export function across(
  edge: Board["edges"][number],
  s: Card,
  t: Card,
  gutter: number,
  gap: number,
): Connector {
  const sx = Math.round(s.x + s.w / 2);
  const tx = Math.round(t.x + t.w / 2);
  const rail = Math.round(s.y + s.h + gap / 2);
  const high = Math.round(t.y - gap / 2);
  return {
    src: edge.src,
    dst: edge.dst,
    d: `M${sx} ${Math.round(s.y + s.h)} V${rail} H${r(gutter)} V${high} H${tx} V${Math.round(t.y - STUB)}`,
    label: edge.label,
    labelX: r(tx + CLEARANCE),
    labelY: r(high + LABEL_BELOW_RAIL),
    ...kindOf(edge),
  };
}
