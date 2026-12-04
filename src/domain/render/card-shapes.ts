/**
 * A card's shape, as its notation's look gives it (out of svg.ts, T429): what
 * is drawn under its words, how far its cut corners push the marks of its strip
 * inward, whether its outline is shaded, and how the key under a drawing shows
 * it small. One row a shape. What a shape adds
 * above the strip of the id, a person's head or a database's lid, is the
 * layout's: headOf in scene.ts.
 */
import type { Shape } from "../formats/types.ts";
import { type Card, LID_HEAD, PERSON_HEAD } from "../layout/scene.ts";
import { esc } from "./escape.ts";

interface Drawn {
  /** Under the words: `fill` is the shape's class and colour, ready to write. */
  body(c: Card, fill: string): string;
  /** How far the id and the marks of the strip move inward. */
  inset: number;
  /** Filled with a little of its kind's tone, in outline: C4's external system (S449). */
  shaded?: true;
  /** Drawn small, `w` by `h`, in the key under a drawing; a rounded box by default. */
  key?(w: number, h: number, fill: string): string;
}

const box = (w: number, h: number, fill: string, radius: number): string =>
  `<rect ${fill} width="${w}" height="${h}" rx="${radius}"/>`;
const rect = (c: Card, fill: string, radius: number): string => box(c.w, c.h, fill, radius);

/** Cut corners, left and right, a pointed side each way. */
function diamond(c: Card, fill: string): string {
  const cut = 14;
  const points = `${cut},0 ${c.w - cut},0 ${c.w},${c.h / 2} ${c.w - cut},${c.h} ${cut},${c.h} 0,${c.h / 2}`;
  return `<polygon ${fill} points="${points}"/>`;
}

/** C4's person (S449): its shoulders rounder than its foot, its head's radius. */
const [SHOULDER, FOOT, HEAD_R] = [22, 8, 24];
/** Where the head's circle, standing on the top of the card, crosses the top of the body. */
const CROSS = Math.sqrt(HEAD_R ** 2 - (HEAD_R + 1 - PERSON_HEAD) ** 2);

/** C4's person (S449): one outline, a head rising out of a body. */
function person(c: Card, fill: string): string {
  const x = c.w / 2;
  return (
    `<path ${fill} d="M${SHOULDER} ${PERSON_HEAD}H${x - CROSS}A${HEAD_R} ${HEAD_R} 0 1 1 ${x + CROSS} ${PERSON_HEAD}` +
    `H${c.w - SHOULDER}a${SHOULDER} ${SHOULDER} 0 0 1 ${SHOULDER} ${SHOULDER}V${c.h - FOOT}` +
    `a${FOOT} ${FOOT} 0 0 1 ${-FOOT} ${FOOT}H${FOOT}a${FOOT} ${FOOT} 0 0 1 ${-FOOT} ${-FOOT}` +
    `V${PERSON_HEAD + SHOULDER}a${SHOULDER} ${SHOULDER} 0 0 1 ${SHOULDER} ${-SHOULDER}Z"/>`
  );
}

/** A person in the key: a head on a body, too small for the card's head to scale down to. */
const personKey = (w: number, h: number, fill: string): string =>
  `<path ${fill} d="M4 6H${w - 4}a4 4 0 0 1 4 4V${h}H0V10a4 4 0 0 1 4 -4ZM${w / 2 - 3} 3a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z"/>`;

/** C4's database (S449): a cylinder `lid` tall at the top, the front edge of its lid drawn over it. */
function cylinder(w: number, h: number, fill: string, lid: number): string {
  const [rx, ry] = [w / 2, lid / 2];
  const side = `M0 ${ry}A${rx} ${ry} 0 0 1 ${w} ${ry}V${h - ry}A${rx} ${ry} 0 0 1 0 ${h - ry}Z`;
  return `<path ${fill} d="${side}M0 ${ry}A${rx} ${ry} 0 0 0 ${w} ${ry}"/>`;
}

const SHAPES: Record<Shape, Drawn> = {
  sticky: { body: (c, fill) => rect(c, fill, 2), inset: 0 },
  sharp: { body: (c, fill) => rect(c, fill, 0), inset: 0 },
  box: { body: (c, fill) => rect(c, fill, 8), inset: 0 },
  pill: { body: (c, fill) => rect(c, fill, c.h / 2), inset: 16, key: (w, h, fill) => box(w, h, fill, h / 2) },
  diamond: { body: diamond, inset: 16 },
  person: { body: person, inset: 8, key: personKey },
  cylinder: {
    body: (c, fill) => cylinder(c.w, c.h, fill, LID_HEAD),
    inset: 0,
    key: (w, h, fill) => cylinder(w, h, fill, 6),
  },
  external: { body: (c, fill) => rect(c, fill, 8), inset: 0, shaded: true },
};

/** The class and colour a shape is drawn with: shaded, in outline, where its row says so. */
const paint = (shape: Shape, colour: string): string =>
  `class="card-shape${SHAPES[shape].shaded ? " is-shaded" : ""}" fill="${esc(colour)}"`;

/** A kind's shape, small, in the key under a drawing. */
export function keyMarkup(shape: Shape, w: number, h: number, colour: string): string {
  const drawn = SHAPES[shape];
  return drawn.key ? drawn.key(w, h, paint(shape, colour)) : box(w, h, paint(shape, colour), 3);
}

/** The card's shape, in its colour. */
export const shapeMarkup = (c: Card): string => SHAPES[c.shape].body(c, paint(c.shape, c.fill));

/** How far a shape's cut corners push the id and the author mark inward. */
export const inset = (c: Card): number => SHAPES[c.shape].inset;
