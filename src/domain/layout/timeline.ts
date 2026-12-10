/**
 * Timeline layout: one row per element type, one column per step in time.
 * Columns are numbered from 1. Elements sharing a cell stack in board order. A
 * spare column stays open on the right so the timeline can always be extended.
 */

import { type ActivitySpan, activitySpans, holds } from "../activities.ts";
import { lastColumn } from "../columns.ts";
import type { Format } from "../formats.ts";
import { type Locale, WORDS } from "../i18n.ts";
import { laneOfStory, storiesByLane, storyLaneName } from "../story-lanes.ts";
import type { Board, Element } from "../workspace.ts";
import { laneTally, spanTally, TALLY_H, tallies } from "./progress.ts";
import {
  type Band,
  CARD_W,
  type Card,
  elementHeight,
  MARGIN,
  type Room,
  type Scene,
  type Seen,
  type Target,
  wrap,
} from "./scene.ts";
import { COL_W, FOLD_W, HEADER_W, type StepColumns } from "./step-columns.ts";
import { FOLDED_LANE_H, type Folds, foldsOf } from "./timeline-folds.ts";

export { COL_W } from "./step-columns.ts";

const TOP_H = 32;
/** What a caption under a step number holds, at the size it is drawn. */
const CAPTION_CHARS = 26;
const ROW_PAD = 12;
const STACK_GAP = 8;
const EMPTY_ROW_H = 44;
/** The line at the top of an open lane of stories that holds its name, across the board (T609). */
const LANE_TITLE_H = 22;
/**
 * How far either side of the rule between two steps their headings offer a
 * column: the half of its "+" and a little more. The rest of a heading is the
 * handle that moves the step.
 */
const EDGE_REACH = 18;

interface Row {
  type: string;
  y: number;
  h: number;
  /** The lane of the stories this row holds, once a story map has two lanes (T404). */
  lane?: string;
  /** How many stories that lane holds. */
  count?: number;
  /** Folded by the reader (T400): a narrow strip, its stories not laid. */
  folded?: true;
  /** Open, a lane's line for its name, over its stories (T609); 0 for any other row. */
  head: number;
}

export interface TimelineGrid {
  rows: Row[];
  columns: number;
}

export function timelineGrid(board: Board, format: Format, folds = foldsOf(board)): TimelineGrid {
  let y = TOP_H;
  const counted = tallies(board, format);
  const rowOf = (type: string, cards: Element[], lane?: string): Row => {
    const shut = lane !== undefined && folds.lanes.has(lane);
    // The activities' row keeps room under its cards for their tally (T523).
    const room = type === format.backbone?.[0] && counted ? TALLY_H : 0;
    // An open lane's name has its own line over its stories (T609).
    const head = lane !== undefined && !shut ? LANE_TITLE_H : 0;
    const h = shut ? FOLDED_LANE_H : openHeight(cards) + room + head;
    const row = {
      type,
      y,
      h,
      head,
      ...(lane === undefined ? {} : { lane, count: cards.length }),
      ...(shut ? { folded: true as const } : {}),
    };
    y += h;
    return row;
  };
  const rows = format.types.flatMap((type) => {
    const cards = board.elements.filter((e) => e.type === type.id && !folds.hidden(e.col));
    // The stories' row is one band per lane, its stories in it (T404).
    const lanes = type.id === format.sliced ? storiesByLane(board, cards) : [];
    if (lanes.length === 0) return [rowOf(type.id, cards)];
    return lanes.map(({ lane, stories }) => rowOf(type.id, stories, lane));
  });
  return { rows, columns: lastColumn(board) + 1 };
}

/** Where a row's first card stands. */
const cardsTop = (row: Row): number => row.y + ROW_PAD + row.head;

/** How tall an open row is for its cards: its tallest stack, padded, or the height of an empty one. */
function openHeight(cards: Element[]): number {
  const tallest = Math.max(0, ...cellHeights(cards));
  return tallest === 0 ? EMPTY_ROW_H : 2 * ROW_PAD + tallest;
}

/** The row a card sits in: its type's, and of the stories, its lane's. */
function rowFor(board: Board, rows: readonly Row[], e: Pick<Element, "type" | "lane">): Row | undefined {
  return rows.find((row) => row.type === e.type && inRow(board, row, e));
}

/** Whether a card of the row's type is in that row: of a row of a lane, in that lane. */
const inRow = (board: Board, row: Row, e: Pick<Element, "lane">): boolean =>
  row.lane === undefined || row.lane === laneOfStory(board, e);

/** Per column, the room its stack takes: each card as tall as its label, a gap between two. */
function cellHeights(elements: Element[]): number[] {
  const heights = new Map<number, number>();
  for (const e of elements) {
    const above = heights.get(e.col);
    heights.set(e.col, (above === undefined ? 0 : above + STACK_GAP) + elementHeight(e));
  }
  return [...heights.values()];
}

export function layoutTimeline(
  board: Board,
  format: Format,
  card: (e: Element, x: number, y: number) => Card,
  locale: Locale,
  seen?: Seen,
): Scene {
  const folds = foldsOf(board, seen);
  const grid = timelineGrid(board, format, folds);
  const width = folds.steps.width(grid.columns) + MARGIN;
  const bottom = grid.rows.reduce((max, row) => Math.max(max, row.y + row.h), TOP_H);
  const activities = activityBands(board, format, grid.rows, folds, bottom, locale);
  // A folded activity's strip over the lanes' lines of name, its upright name whole (T620).
  const bands = [
    ...stepBands(folds, grid.columns, captionsOf(board, format, grid.columns), bottom),
    ...rowBands(grid.rows, format, width, locale),
    ...activities.filter((b) => !b.folded),
    ...laneBands(board, format, grid.rows, width, locale, folds),
    ...activities.filter((b) => b.folded),
  ];
  const first = grid.rows.find((row) => row.type === format.backbone?.[0]);
  return {
    width,
    height: bottom + MARGIN,
    bands,
    cards: placeCards(board, grid.rows, card, folds),
    connectors: [],
    ...(first ? { backbone: first.y + first.h } : {}),
  };
}

/** One band per step, as tall as the rows and the lanes, its caption under its number. */
function stepBands(
  { steps, hidden }: Folds,
  columns: number,
  captions: string[][] | undefined,
  bottom: number,
): Band[] {
  const bands: Band[] = [];
  for (let col = 1; col <= columns; col++) {
    // A folded activity's steps are its band (activityBands).
    if (hidden(col)) continue;
    const caption = captions?.[col - 1];
    bands.push({
      kind: "step",
      id: String(col),
      label: String(col),
      x: steps.x(col),
      y: 0,
      w: steps.w(col),
      h: bottom,
      ...(caption ? { caption } : {}),
    });
  }
  return bands;
}

/** One band per row, the whole width, named by its type. */
function rowBands(rows: readonly Row[], format: Format, width: number, locale: Locale): Band[] {
  return rows.flatMap((row) => {
    // A row cut into lanes is drawn by its lanes.
    if (row.lane !== undefined) return [];
    const type = format.types.find((t) => t.id === row.type);
    return {
      kind: "row",
      id: row.type,
      label: type?.label[locale] ?? row.type,
      x: 0,
      y: row.y,
      w: width,
      h: row.h,
      swatch: type?.fill,
    };
  });
}

/** Inside an activity's band, the room left to the step columns' rules. */
const SPAN_INSET = 4;

/** Per activity, a band across the columns it owns, in the activities' row, in its colour (T370). */
function activityBands(
  board: Board,
  format: Format,
  rows: readonly Row[],
  folds: Folds,
  bottom: number,
  locale: Locale,
): Band[] {
  const words = WORDS[locale];
  const kind = format.backbone?.[0];
  const row = rows.find((r) => r.type === kind);
  const swatch = format.types.find((t) => t.id === kind)?.fill;
  return folds.spans.flatMap((span): Band[] => {
    const shut = folds.ids?.has(span.id) === true;
    const common = {
      kind: "activity" as const,
      id: span.id,
      label: span.label,
      ...(swatch ? { swatch } : {}),
    };
    // Folded by its reader (T416): one narrow band down the board, the cards it keeps counted.
    if (shut) {
      const folded = foldedSpan(board, span, folds.steps, bottom);
      return [{ ...common, ...folded, folded: true, foldSaid: words.openActivity(span.label, folded.count) }];
    }
    if (!row) return [];
    const { steps } = folds;
    const x = steps.x(span.from) + SPAN_INSET;
    const w = steps.x(span.to + 1) - steps.x(span.from) - 2 * SPAN_INSET;
    // Where a reader folds, its button says so.
    const fold = folds.ids ? { folded: false, foldSaid: words.foldActivity(span.label) } : {};
    return [{ ...common, x, y: row.y, w, h: row.h, ...fold, ...spanTally(board, format, span, locale) }];
  });
}

/** Where a folded activity stands, and how many cards its columns keep. */
function foldedSpan(board: Board, span: ActivitySpan, steps: StepColumns, bottom: number) {
  const count = board.elements.filter((e) => holds(span, e.col)).length;
  // Under the steps' numbers, which stay frozen over it.
  return { x: steps.x(span.from), y: TOP_H, w: FOLD_W, h: bottom - TOP_H, count };
}

/**
 * One band per lane of a story map, the whole width, its stories in it, named in the
 * reader's language. The page knows it as a band of kind "slice" (S376).
 */
function laneBands(
  board: Board,
  format: Format,
  rows: readonly Row[],
  width: number,
  locale: Locale,
  folds: Folds,
): Band[] {
  const words = WORDS[locale];
  return rows.flatMap((row) => {
    if (row.lane === undefined) return [];
    const label = storyLaneName(board, row.lane, locale);
    // Where a reader folds, its button says what it does (T400).
    const folded = row.folded === true;
    const said = folded ? words.openStoryLane(label, row.count ?? 0) : words.foldStoryLane(label);
    const focused = folds.focus === row.lane;
    const focusSaid = focused ? words.unfocusStoryLane : words.focusStoryLane(label);
    const fold = folds.ids ? { folded, foldSaid: said, focused, focusSaid } : {};
    // How many stories it holds: what its name says to a screen reader (T363).
    return [
      {
        kind: "slice" as const,
        id: row.lane,
        label,
        count: row.count,
        ...laneTally(board, format, row.lane, locale),
        x: 0,
        y: row.y,
        w: width,
        h: row.h,
        ...(row.head ? { head: row.head } : {}),
        ...fold,
      },
    ];
  });
}

/** Each card in its cell, below the ones already placed there, in board order. */
function placeCards(
  board: Board,
  rows: readonly Row[],
  card: (e: Element, x: number, y: number) => Card,
  { steps, hidden }: Folds,
): Card[] {
  const cards: Card[] = [];
  /** Per cell, where its next card goes, below the ones already placed. */
  const filled = new Map<string, number>();
  for (const e of board.elements) {
    const row = rowFor(board, rows, e);
    if (!row || row.folded || hidden(e.col)) continue;
    const cell = `${e.type}:${e.col}:${row.lane ?? ""}`;
    const above = filled.get(cell) ?? 0;
    const x = steps.x(e.col) + (steps.w(e.col) - CARD_W) / 2;
    const placed = card(e, x, cardsTop(row) + above);
    cards.push(placed);
    filled.set(cell, above + placed.h + STACK_GAP);
  }
  return cards;
}

/**
 * Per step, a line for each kind of the backbone: the card of that kind in the
 * step, the first when several; the first kind's, the activity, runs on over the
 * columns it owns (activitySpans), the spare one at the right included.
 */
function captionsOf(board: Board, format: Format, columns: number): string[][] | undefined {
  const kinds = format.backbone;
  if (!kinds) return undefined;
  const short = (label: string): string => wrap(label.replace(/\s+/g, " ").trim(), CAPTION_CHARS, 1)[0] ?? "";
  const spans = activitySpans(board, kinds[0], columns);
  const captions: string[][] = [];
  for (let col = 1; col <= columns; col++) {
    captions.push(
      kinds.map((kind, index) => {
        const owner = index === 0 ? spans.find((s) => holds(s, col)) : undefined;
        const label = owner?.label ?? board.elements.find((e) => e.type === kind && e.col === col)?.label;
        return label ? short(label) : "";
      }),
    );
  }
  return captions;
}

/** Above the rows: the edge between two steps nearest to `x`, to insert a column there, or the step itself. */
function locateHeading(board: Board, { steps, hidden }: Folds, x: number): Target {
  const edge = steps.edge(x);
  const inReach = x >= HEADER_W - COL_W / 2 && edge <= lastColumn(board);
  // Near an edge, a column to insert there; in the middle of a heading, the step itself.
  const step = steps.at(x);
  // A folded activity's band offers no step of its own: the reader opens it first (T416).
  if (hidden(step)) return { kind: "none" };
  if (Math.abs(x - steps.x(edge)) > EDGE_REACH && step >= 1 && step <= lastColumn(board))
    return { kind: "step-head", col: step };
  return inReach ? { kind: "boundary", col: edge } : { kind: "none" };
}

/**
 * The cell under a point; above the rows, the edge between two steps nearest
 * to it, as far as steps hold cards; `none` outside the grid.
 */
export function locateInTimeline(
  board: Board,
  format: Format,
  x: number,
  y: number,
  moving?: string,
  seen?: Seen,
): Target {
  const folds = foldsOf(board, seen);
  const { steps } = folds;
  if (y >= 0 && y < TOP_H) return locateHeading(board, folds, x);
  const grid = timelineGrid(board, format, folds);
  const row = grid.rows.find((candidate) => y >= candidate.y && y < candidate.y + candidate.h);
  const col = steps.at(x);
  // In the margin, the name of a lane of the stories, or their row while they have one lane (T363).
  if (row && format.sliced === row.type && x >= 0 && x < HEADER_W)
    return { kind: "lane-name", lane: row.lane ?? "" };
  if (!row || row.folded || col < 1 || col > grid.columns || folds.hidden(col)) return { kind: "none" };
  // The stack as it would be without the card in the hand: the drop lands before the first card whose upper half is under the pointer.
  let top = cardsTop(row);
  const before = board.elements
    .filter((e) => e.col === col && e.type === row.type && e.id !== moving && inRow(board, row, e))
    .find((e) => {
      const h = elementHeight(e);
      const under = y < top + h / 2;
      top += h + STACK_GAP;
      return under;
    });
  const lane = row.lane === undefined ? {} : { lane: row.lane };
  return { kind: "cell", col, type: row.type, ...(before ? { before: before.id } : {}), ...lane };
}

/** The free room of a cell: under its stack, or from the top of an empty cell, down to the foot of its row. */
export function roomInTimeline(
  board: Board,
  format: Format,
  col: number,
  type: string,
  seen?: Seen,
  lane = "",
): Room | undefined {
  const folds = foldsOf(board, seen);
  const { steps } = folds;
  const grid = timelineGrid(board, format, folds);
  // A new story goes in its version, To sort where none is asked: that band holds the room (T677).
  const row = rowFor(board, grid.rows, { type, lane });
  if (!row || col < 1 || col > grid.columns) return undefined;
  const [stack] = cellHeights(
    board.elements.filter((e) => e.type === type && e.col === col && inRow(board, row, e)),
  );
  // Under the name of an open lane (T609).
  const y = stack === undefined ? row.y + row.head : cardsTop(row) + stack;
  return { x: steps.x(col) + (steps.w(col) - CARD_W) / 2, y, w: CARD_W, h: row.y + row.h - y };
}

/** Where an edge between two steps is pointed at: on its rule, as high as the heading of the steps. */
/** The heading of a step: where what is done to the whole column is offered. */
export function stepHeading(board: Board, col: number, seen?: Seen): Room {
  const { steps } = foldsOf(board, seen);
  return { x: steps.x(col), y: 0, w: steps.w(col), h: TOP_H };
}

export function roomOnBoundary(board: Board, col: number, seen?: Seen): Room {
  const { steps } = foldsOf(board, seen);
  return { x: steps.x(col), y: 0, w: 0, h: TOP_H };
}

/** The top of a step, under its number: where what is done to the whole step is offered. */
export function stepTop(board: Board, col: number, seen?: Seen): Room {
  const { steps } = foldsOf(board, seen);
  return { x: steps.x(col), y: TOP_H, w: steps.w(col), h: 0 };
}

/**
 * The step a column dragged by its heading would take the number of, with the pointer at `x`; undefined where it
 * is. Let go on a folded activity, a step goes last of its steps, from either side (T525). A column that starts an
 * activity carries it whole (T524): the line stands past the activity it is let go on, by the side it came from.
 */
export function dropStep(board: Board, x: number, from: number, seen?: Seen): number | undefined {
  const { steps, spans, hidden } = foldsOf(board, seen);
  const last = lastColumn(board);
  const to = Math.min(last, Math.max(1, steps.at(x)));
  const under = spans.find((s) => holds(s, to));
  const own = spans.find((s) => s.from === from);
  if (own) return pastActivity(own, under);
  if (under && hidden(to) && !holds(under, from)) return from < under.from ? under.to : under.to + 1;
  return to === from ? undefined : to;
}

/** The column whose edge an activity carried whole lands at: past `other`, on the side it came from; else none. */
function pastActivity(own: ActivitySpan, other: ActivitySpan | undefined): number | undefined {
  if (!other || other === own) return undefined;
  return other.from > own.from ? other.to : other.from;
}
