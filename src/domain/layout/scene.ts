/**
 * A scene is geometry and nothing else: where each card, band and connector goes.
 * Layouts produce it from a board; painters (SVG export, the live page) consume it
 * and know nothing about formats.
 */
import type { Actor } from "../events.ts";
import type { Shape } from "../formats.ts";
import type { Chosen } from "../render/labels.ts";

export interface Card {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  lines: string[];
  fill: string;
  ink: string;
  shape: Shape;
  /** In a column that scrolls alone, how much of the card the edges of its window hide, at its head and at its foot (S354). */
  cut?: { top: number; bottom: number };
  /** On top of a pile of cards that say the same (T458), how many are under it: a sheet is drawn for each, a few at most. */
  pile?: number;
  /** The whole label, on one line: what `lines` shows of it, uncut. */
  label: string;
  /** The tooltip: id, type and who added it, in the reader's language. */
  tip: string;
  by: Actor;
  hasDetail: boolean;
  /** The detail as written: the tooltip carries it, for a reader who does not open the editor. */
  detail?: string;
  /** The labels it wears, as kept: drawn as chips at its foot. */
  labels?: string[];
  /** Of the keys of its labels, those whose colour was chosen, and the colour by name. */
  tints?: Record<string, string>;
  /** The start of the detail, under the name, on a board whose workshop shows it (see `Format.describes`). */
  blurb?: string[];
  /** The blurb is a list, one item a line, drawn from the left under a rule: a class's properties (T410). */
  listed?: true;
  /** Drawn in outline (see `Format.look`): the colour of its kind on a light page and on a dark one. */
  tone?: { light: string; dark: string };
  /** What it is, in brackets, under its name: [Person]. */
  kind?: string;
  /** What the card stands for is done. */
  done: boolean;
  /** Its kin, beside its id: the card it splits, or how many of the cards that split it are done (see kin.ts). */
  kin?: string;
  /** The story a task's ↳ leads to, the first of several (T613). */
  up?: string;
  /** Open notes pinned to this card. */
  notes: number;
  /** Drawn round the cards it holds, open inside: its name at its head (S456). */
  frame?: true;
  /** Drawn as a message's arrow across its row, not as a sticky (T585). */
  arrow?: Arrow;
}

/** The head of a frame, over the cards it holds: its id, its name and its kind. */
export const FRAME_HEAD = 48;

/** What of a card covers the board: all of it, or a frame's head alone, as its inside is open. */
export const solid = (c: Card): Card => (c.frame ? { ...c, h: FRAME_HEAD } : c);

/**
 * A labelled region behind the cards: a type row, a step column, a lane, the name of an
 * axis beside a plan, a story map's lane across, or the columns an activity owns (T370).
 */
export interface Band {
  kind: "row" | "step" | "lane" | "axis" | "slice" | "activity";
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** The colour of the stickies this band holds, when it holds one kind. */
  swatch?: string;
  count?: number;
  /** On a story map, its stories still open out of all, in the reader's words (T523). */
  tally?: string;
  /** A story map's open lane: the height of the line its name has at its top, over its stories (T609). */
  head?: number;
  /** What a lane stands for, when its name alone does not say it. */
  hint?: string;
  /**
   * A lane the reader may fold: whether it is, and what its button says. Undefined
   * where no reader folds: on paper, and in the cells of a plan.
   */
  /** In a column that scrolls alone (S306): its cards out of view above and below, how far it is scrolled of the most it can be, and the room its cards show in. */
  above?: number;
  below?: number;
  skip?: number;
  most?: number;
  room?: number;
  folded?: boolean;
  foldSaid?: string;
  /** A story map's open version where a reader folds: whether it is in focus, and what its button says (S503). */
  focused?: boolean;
  focusSaid?: string;
  /** A step of a story map: the activity and the step card it belongs to, one line each. */
  caption?: string[];
  /** An axis: the words for where it starts and where it ends. */
  low?: string;
  high?: string;
}

export interface Connector {
  src: string;
  dst: string;
  /** SVG path data. */
  d: string;
  label?: string;
  labelX: number;
  labelY: number;
  /** Its name found no spot free of cards and other names: it is read on hover, not written. */
  unwritten?: true;
  /** A plain relation: drawn with no arrow (T332). */
  undirected?: true;
  /** Drawn dashed: a lifeline, or a return of a sequence (S371). */
  dashed?: true;
}

/**
 * A sequence's message drawn as its arrow (S371, T585), in the card's own frame: the card is the row the arrow
 * takes, so that it is picked, named, noted and removed as any card. Its name is cut to `nameWidth`, on a ground of
 * its own, so that no lifeline strikes it through.
 */
export interface Arrow {
  /** Its sender and its receiver: the participants the arrow joins, for a painter that binds it to them. */
  from: string;
  to: string;
  d: string;
  dashed?: true;
  nameX: number;
  nameY: number;
  nameWidth: number;
}

export interface Scene {
  width: number;
  height: number;
  bands: Band[];
  cards: Card[];
  connectors: Connector[];
  /** On a story map, where its first backbone row ends: scrolled past it, the steps show their captions. */
  backbone?: number;
}

/**
 * What the page gives a layout: the width the board has on screen, and the
 * lanes its reader folded (S307). The fold is the reader's own, as a panel's
 * is: the journal knows nothing of it.
 */
export interface View {
  span?: number;
  folded?: ReadonlySet<string>;
  /** Per key of label, the colour chosen for it in the project. */
  colours?: Chosen;
  /** How tall a column may be on screen (S306): a taller one lays the cards that fit, and scrolls alone. */
  tall?: number;
  /** Per lane, how far the reader scrolled it, in the board's own units. */
  skip?: ReadonlyMap<string, number>;
  /** The piles the reader opened (T459), by their top: each card of them laid under it. */
  opened?: ReadonlySet<string>;
  /** A story map's version the reader has in focus (S503): its button says it is pressed. */
  focus?: string;
}
/** The width alone, or all the page gives. */
export type Seen = number | View | undefined;
export const spanOf = (seen: Seen): number | undefined => (typeof seen === "object" ? seen.span : seen);

/** A free rectangle of the board, in scene coordinates. */
export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where a pointer position lands, in the board's own terms. */
export type Target =
  /**
   * `before`: the card of the cell a drop would land before; none at the foot of its stack.
   * `lane`: in the stories' row of a story map drawn in lanes, the lane of the band under the pointer (T363).
   */
  | { kind: "cell"; col: number; type: string; before?: string; lane?: string }
  /** In the margin of a story map, the name of a lane; "" for the stories' row of a map of one lane (T363). */
  | { kind: "lane-name"; lane: string }
  | { kind: "slot"; lane: string; before?: string }
  /** On a sequence, a card's place is its order: the card of its own kind a drop lands before; last with none (T598). */
  | { kind: "order"; before?: string }
  /** The edge between two steps of a timeline: a column inserted there takes the number `col`. */
  | { kind: "boundary"; col: number }
  /** The middle of a step's heading: what is done to the whole column. */
  | { kind: "step-head"; col: number }
  /** The edge between two lane headings of a kanban: a lane added there goes before `before`, else last. */
  | { kind: "lane-edge"; before?: string }
  | { kind: "none" };

export const CARD_W = 152;
/** The tallest card: a label of `WRAP_LINES` lines. */
export const CARD_H = 88;
/** The shortest card: one line, with room for the id above it and the marks around it. */
export const CARD_MIN_H = 48;
export const MARGIN = 24;

/** Characters per line and lines per card that fit `CARD_W` × `CARD_H` at 13px. */
export const WRAP_CHARS = 20;
export const WRAP_LINES = 4;
/** The height of one line of label. */
export const LINE_H = 16;
/** What a card needs besides its label: the id strip above, the breathing room below. */
const CARD_CHROME = CARD_H - WRAP_LINES * LINE_H;

/** Lines of description a card shows at most, and the height of one, at 11px. */
export const BLURB_LINES = 3;
export const BLURB_H = 13;
/** Between the name and the description. */
const BLURB_GAP = 4;
/** The line that says what a card is, under its name. */
export const KIND_H = 14;
/** What a person's head adds above its body, where the strip of the id starts (S449). */
export const PERSON_HEAD = 40;
/** What a database's lid adds above the strip of the id. */
export const LID_HEAD = 18;

/** The room a shape takes above the strip of the id: the card is that much taller, its strip that much lower. */
const HEADS: Partial<Record<Shape, number>> = { person: PERSON_HEAD, cylinder: LID_HEAD };
export const headOf = (shape: Shape | undefined): number => (shape && HEADS[shape]) ?? 0;

/** What a description of this many lines adds to a card. */
export function blurbHeight(lines: number): number {
  return lines > 0 ? BLURB_GAP + lines * BLURB_H : 0;
}

const HEADING = /^\s*#{1,6}\s+/;
const ITEM = /^\s*(?:[-*+]|\d{1,9}[.)])\s+/;
/** One word, a colon, and words after it: « Intention : … ». */
const RUBRIC = /^\p{L}[\p{L}'’-]{0,19} ?: +(?=\S)/u;

/**
 * A detail as plain words on one line: its first paragraph, without the marks of its markdown. A heading
 * alone over it is said first, a dash after it, and the items of a list stand apart by a dot (T696).
 */
export function plainDetail(detail: string): string {
  const paragraphs = detail.split(/\n\s*\n/);
  const body = paragraphs.findIndex((p) => !p.split("\n").every((line) => HEADING.test(line)));
  const lines = paragraphs
    .slice(0, body < 0 ? paragraphs.length : body + 1)
    .join("\n")
    .split("\n")
    .filter((line) => line.trim());
  const said = lines.map((line, i) => {
    if (HEADING.test(line)) return `${line.replace(HEADING, "")} —`;
    // A list stands apart from what comes before it, unless a heading or a line ending with a colon announces it.
    const before = lines[i - 1] ?? "";
    const after =
      ITEM.test(line) && i > 0 && !HEADING.test(before) && !before.trimEnd().endsWith(":") ? "· " : "";
    return after + line.replace(ITEM, "");
  });
  return (
    said
      .join(" ")
      .replace(/\[([^\]\n]+)\]\([^()\s]+\)/g, "$1")
      .replace(/(\*\*|__|`)/g, "")
      .replace(/(^|\s)[*_]([^*_\s][^*_]*?)[*_](?=\s|[.,;:!?)]|$)/g, "$1$2")
      .replace(/\s+/g, " ")
      .replace(/\s*—$/, "")
      .trim()
      // A rubric that opens it, one word and a colon as our cards open, says nothing of the card (O2).
      .replace(RUBRIC, "")
  );
}

/** The row of chips at the foot of a card that wears labels. */
export const LABELS_H = 20;

/** What a card's labels add to it: one row of chips, or nothing. */
export function labelsHeight(labels: readonly string[] | undefined): number {
  return labels && labels.length > 0 ? LABELS_H : 0;
}

/** The height of the card an element is drawn as, in a layout of stacked stickies: its label, then its labels. */
export function elementHeight(e: { label: string; labels?: readonly string[] }, chars = WRAP_CHARS): number {
  return labelHeight(e.label, chars) + labelsHeight(e.labels);
}

/** A card is as tall as its label: the height of one that shows this many lines. */
export function cardHeight(lines: number): number {
  return Math.max(CARD_MIN_H, CARD_CHROME + lines * LINE_H);
}

/** The height of the card that shows this label, in a layout of stacked stickies, `chars` to a line. */
export function labelHeight(label: string, chars = WRAP_CHARS): number {
  return cardHeight(wrap(label, chars).length);
}

/** How many characters a line of a card this wide holds: as many as `CARD_W` holds, in proportion. */
export function charsFor(width: number): number {
  return Math.floor((width * WRAP_CHARS) / CARD_W);
}

/** Breaks a label into at most `maxLines` lines of at most `width` characters, ending with … when cut. */
export function wrap(label: string, width = WRAP_CHARS, maxLines = WRAP_LINES): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of label.split(/\s+/).filter(Boolean)) {
    let rest = word;
    while (rest.length > width) {
      if (current) {
        lines.push(current);
        current = "";
      }
      const cut = breakAt(rest, width);
      lines.push(cut.line);
      rest = cut.rest;
    }
    if (current && current.length + 1 + rest.length > width) {
      lines.push(current);
      current = rest;
    } else {
      current = current ? `${current} ${rest}` : rest;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= maxLines) return lines.length > 0 ? lines : [""];
  const kept = lines.slice(0, maxLines);
  const last = kept[maxLines - 1] ?? "";
  kept[maxLines - 1] = `${last.slice(0, width - 1).trimEnd()}…`;
  return kept;
}

/**
 * Where a word too long for a line is cut: after its last slash or hyphen that
 * fits, as a reader would; otherwise one character short, with a hyphen that
 * says the word goes on.
 */
function breakAt(word: string, width: number): { line: string; rest: string } {
  const head = word.slice(0, width);
  const own = Math.max(head.lastIndexOf("/"), head.lastIndexOf("-"));
  if (own > 0) return { line: word.slice(0, own + 1), rest: word.slice(own + 1) };
  return { line: `${word.slice(0, width - 1)}-`, rest: word.slice(width - 1) };
}

/** The name a card is heard by: its words first, then what the tooltip says of it. */
export function cardName(card: Pick<Card, "label" | "tip">): string {
  return `${card.label} · ${card.tip}`;
}

/** A smooth connector between two cards, leaving and entering on the sides that face each other. */
export function curve(a: Card, b: Card, label?: string): Connector {
  const gap = 4;
  const ax = a.x + a.w / 2;
  const ay = a.y + a.h / 2;
  const bx = b.x + b.w / 2;
  const by = b.y + b.h / 2;
  const sideways = Math.abs(bx - ax) >= Math.abs(by - ay);
  let d: string;
  let sx: number;
  let sy: number;
  let tx: number;
  let ty: number;
  if (sideways) {
    const dir = bx >= ax ? 1 : -1;
    sx = ax + (dir * a.w) / 2;
    tx = bx - dir * (b.w / 2 + gap);
    sy = ay;
    ty = by;
    const pull = dir * Math.max(20, Math.abs(tx - sx) / 2);
    d = `M${r(sx)} ${r(sy)} C${r(sx + pull)} ${r(sy)} ${r(tx - pull)} ${r(ty)} ${r(tx)} ${r(ty)}`;
  } else {
    const dir = by >= ay ? 1 : -1;
    sy = ay + (dir * a.h) / 2;
    ty = by - dir * (b.h / 2 + gap);
    sx = ax;
    tx = bx;
    const pull = dir * Math.max(16, Math.abs(ty - sy) / 2);
    d = `M${r(sx)} ${r(sy)} C${r(sx)} ${r(sy + pull)} ${r(tx)} ${r(ty - pull)} ${r(tx)} ${r(ty)}`;
  }
  return { src: a.id, dst: b.id, d, label, labelX: r((sx + tx) / 2), labelY: r((sy + ty) / 2 - 6) };
}

export function r(n: number): number {
  return Math.round(n * 10) / 10;
}

/** How far each sheet of a pile stands out from the one above, and how many are drawn at most (T458). */
export const SHEET_STEP = 4;
const SHEETS_MOST = 3;

/** How many sheets a pile draws behind its top. */
export const sheetCount = (pile: number | undefined): number => Math.min(pile ?? 0, SHEETS_MOST);

/** The room the sheets of a pile take under and beside its top card. */
export const sheetsOf = (pile: number | undefined): number => sheetCount(pile) * SHEET_STEP;

/** Whether a pile is drawn short (T461): more cards under its top than sheets drawn, a token says how many. */
export const drawnShort = (pile: number | undefined): boolean => (pile ?? 0) > SHEETS_MOST;

/** How many cards a pile holds, its top included. */
export const pileSize = (pile: number | undefined): number => (pile ?? 0) + 1;
