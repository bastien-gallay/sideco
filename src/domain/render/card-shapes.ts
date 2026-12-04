/**
 * A card's shape, as its notation's look gives it (out of svg.ts, T429): what
 * is drawn under its words, how far its cut corners push the marks of its strip
 * inward, and the room a mark above its name takes. One row a shape: a new one
 * (S449) is one more row.
 */
import type { Shape } from "../formats/types.ts";
import { type Card, PERSON_HEAD } from "../layout/scene.ts";
import { esc } from "./escape.ts";

interface Drawn {
  /** Under the words: `fill` is the shape's class and colour, ready to write. */
  body(c: Card, fill: string): string;
  /** How far the id and the marks of the strip move inward. */
  inset: number;
  /** The room a mark above the name takes, under the strip of the id. */
  head: number;
}

const rect = (c: Card, fill: string, radius: number): string =>
  `<rect ${fill} width="${c.w}" height="${c.h}" rx="${radius}"/>`;

/** Cut corners, left and right, a pointed side each way. */
function diamond(c: Card, fill: string): string {
  const cut = 14;
  const points = `${cut},0 ${c.w - cut},0 ${c.w},${c.h / 2} ${c.w - cut},${c.h} ${cut},${c.h} 0,${c.h / 2}`;
  return `<polygon ${fill} points="${points}"/>`;
}

/**
 * C4's person, centred above the name: a head and shoulders, 25 px tall.
 * Inside the card, so links still meet its edge and nothing overlaps the card above.
 */
function personMark(c: Card): string {
  const x = c.w / 2;
  return `<g class="card-person" fill="${esc(c.ink)}"><circle cx="${x}" cy="11" r="6"/><path d="M${x - 11} 30a11 9 0 0 1 22 0z"/></g>`;
}

export const SHAPES: Record<Shape, Drawn> = {
  sticky: { body: (c, fill) => rect(c, fill, 2), inset: 0, head: 0 },
  sharp: { body: (c, fill) => rect(c, fill, 0), inset: 0, head: 0 },
  box: { body: (c, fill) => rect(c, fill, 8), inset: 0, head: 0 },
  pill: { body: (c, fill) => rect(c, fill, c.h / 2), inset: 16, head: 0 },
  diamond: { body: diamond, inset: 16, head: 0 },
  person: { body: (c, fill) => `${rect(c, fill, 16)}${personMark(c)}`, inset: 4, head: PERSON_HEAD },
};

/** The card's shape, in its colour. */
export const shapeMarkup = (c: Card): string =>
  SHAPES[c.shape].body(c, `class="card-shape" fill="${esc(c.fill)}"`);

/** How far a shape's cut corners push the id and the author mark inward. */
export const inset = (c: Card): number => SHAPES[c.shape].inset;
