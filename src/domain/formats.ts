/**
 * Workshop formats. A format is data: the kinds of sticky a board accepts, how the
 * board is laid out, and what to tell the agent about it. Adding a workshop means
 * adding a file under formats/ and an entry here, not writing a renderer.
 */
import { C4_CONTAINER } from "./formats/c4-container.ts";
import { C4_CONTEXT } from "./formats/c4-context.ts";
import { CLASS_DIAGRAM } from "./formats/class-diagram.ts";
import { EVENT_STORMING } from "./formats/event-storming.ts";
import { FLOW } from "./formats/flow.ts";
import { IMPACT_EFFORT } from "./formats/impact-effort.ts";
import { KANBAN } from "./formats/kanban.ts";
import { RETRO } from "./formats/retro.ts";
import { SEQUENCE } from "./formats/sequence.ts";
import { STORY_MAP } from "./formats/story-map.ts";
import type { ElementType, Format, LayoutKind } from "./formats/types.ts";
import type { Locale } from "./i18n.ts";
import { idParts } from "./ids.ts";

export type { ElementType, Format, Grid, Lane, LayoutKind, Shape } from "./formats/types.ts";

export const FORMATS: readonly Format[] = [
  EVENT_STORMING,
  FLOW,
  KANBAN,
  STORY_MAP,
  RETRO,
  IMPACT_EFFORT,
  C4_CONTEXT,
  C4_CONTAINER,
  CLASS_DIAGRAM,
  SEQUENCE,
];

/**
 * One answer per layout, each a thunk: a layout added is refused by the compiler wherever the code must say what
 * it does there, rather than taken silently for another (T581, before the sequence of S371).
 */
export const byLayout = <T>(layout: LayoutKind, answers: { readonly [K in LayoutKind]: () => T }): T =>
  answers[layout]();

/** Where a card's cell is: a column of a timeline, a lane of a board of columns; a graph has no cells. */
export const cellAxis = (format: Format): "col" | "lane" | undefined =>
  byLayout(format.layout, {
    timeline: () => "col",
    columns: () => "lane",
    graph: () => undefined,
    sequence: () => undefined,
  });

/** The prefix reserved for notes, on every board. */
export const NOTE_PREFIX = "N";

/** Whether a board's lanes are named and hinted: a board of columns, or a story map's lanes across (T404). */
export const hasLanes = (format: Format | undefined): boolean =>
  format?.layout === "columns" || Boolean(format?.sliced);

/** Whether a board adds, moves and removes its own lanes: a kanban's columns, a story map's lanes across (T404). */
export const addsLanes = (format: Format | undefined): boolean => Boolean(format?.ownLanes || format?.sliced);

/** What a lane is called to the agent: a column of a board of columns, a lane across a story map. */
export const laneWord = (format: Format | undefined): string => (format?.sliced ? "lane" : "column");

/** A board of columns, as a kanban or a retro: lanes of its own, side by side, not the cells of a grid. */
export const hasColumns = (format: Format | undefined): boolean => Boolean(format?.ownLanes && !format.grid);

/**
 * The bands a drawing of the board frames (T439): a board of columns its lanes, a story map its slices, a
 * timeline its columns; a graph none, until S12 groups its cards.
 */
export const frameKind = (format: Format | undefined): "lane" | "slice" | "step" | undefined => {
  if (format?.layout === "columns") return "lane";
  if (format?.layout !== "timeline") return undefined;
  return format.sliced ? "slice" : "step";
};

export function findFormat(id: string): Format | undefined {
  return FORMATS.find((f) => f.id === id);
}

/** A lane's name on a board: the one the board gave it, else its workshop's in the reader's language. */
export function laneName(
  format: Format | undefined,
  board: { lanes: Record<string, string> },
  lane: string,
  locale: Locale,
): string {
  return board.lanes[lane] ?? format?.lanes.find((l) => l.id === lane)?.label[locale] ?? lane;
}

/** The key of `minted` that counts the lanes a board added: they are lane-1, lane-2… */
export const LANE_PREFIX = "lane-";

/** The lanes of a board, in order: its own when it changed them, else its workshop's. */
export function lanesOf(board: { format: string; laneOrder?: readonly string[] }): string[] {
  return board.laneOrder ? [...board.laneOrder] : (findFormat(board.format)?.lanes.map((l) => l.id) ?? []);
}

/** The question a board answers: its own, else its workshop's. */
export function boardPurpose(
  format: Format | undefined,
  board: { purpose?: string },
  locale: Locale,
): string {
  return board.purpose ?? format?.purpose[locale] ?? "";
}

/** What a lane stands for: the board's words, else its workshop's, else nothing. */
export function laneHint(
  format: Format | undefined,
  board: { hints?: Record<string, string> },
  lane: string,
  locale: Locale,
): string | undefined {
  return board.hints?.[lane] ?? format?.lanes.find((l) => l.id === lane)?.hint?.[locale];
}

/** An axis of a plan as the board reads: its name and its two ends, each the board's or its workshop's. */
export function planAxis(
  format: Format,
  board: { axes?: Partial<Record<"x" | "y", { label: string; low?: string; high?: string }>> },
  axis: "x" | "y",
  locale: Locale,
): { label: string; low: string; high: string } | undefined {
  const grid = format.grid;
  if (!grid) return undefined;
  const own = board.axes?.[axis];
  return {
    label: own?.label ?? grid[axis][locale],
    low: own?.low ?? grid.low[locale],
    high: own?.high ?? grid.high[locale],
  };
}

/** The lane whose cards are done, where done is a lane: a kanban's last. None where done is a mark. */
export function doneLane(board: { format: string; laneOrder?: readonly string[] }): string | undefined {
  return findFormat(board.format)?.doneLast ? lanesOf(board).at(-1) : undefined;
}

/** Whether what a card stands for is done: on a kanban, it sits in the last lane; elsewhere, it was marked so. */
export function isDone(
  board: { format: string; laneOrder?: readonly string[] },
  el: { lane: string; done?: boolean },
): boolean {
  const lane = doneLane(board);
  return lane !== undefined ? el.lane === lane : el.done === true;
}

/** Whether a card wears the tick and the strike: where done is a mark, not a lane. */
export function wearsDone(board: { format: string }, el: { done?: boolean }): boolean {
  return !findFormat(board.format)?.doneLast && el.done === true;
}

/** The kind named `typeId` on this format, under its name now or one it had before. */
export function findType(format: Format, typeId: string): ElementType | undefined {
  return format.types.find((t) => t.id === typeId) ?? format.types.find((t) => t.formerIds?.includes(typeId));
}

/** A kind drawn as an arrow, as a sequence's message: not a card of its own place (S371). */
export const drawnAsArrow = (format: Format, typeId: string): boolean =>
  findType(format, typeId)?.arrow !== undefined;

/** The name a card's kind has now on a board of this format: a former one read as the current. */
export function kindNow(formatId: string, typeId: string): string {
  const format = findFormat(formatId);
  return (format && findType(format, typeId)?.id) ?? typeId;
}

/** A workshop's refusal of a kind it has not, naming those it takes with their letters (S472). */
export const noKind = (format: Format, kind: string): string =>
  `${format.name.en} has no "${kind}" (types: ${format.types.map((t) => `${t.id} (${t.prefix})`).join(", ")})`;

export function typeOfId(format: Format, elementId: string): ElementType | undefined {
  return format.types.find((t) => t.prefix === idParts(elementId).prefix);
}
