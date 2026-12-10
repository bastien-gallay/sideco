/**
 * From a board to its scene. The format picks the layout; this module is the only
 * place that knows there are several.
 */
import { byLayout, type ElementType, type Format, findFormat, findType, wearsDone } from "../formats.ts";
import { DEFAULT_LOCALE, formerly, type Locale, WORDS } from "../i18n.ts";
import { kinMark, kinOf, kinSaid } from "../kin.ts";
import { kindOf } from "../model.ts";
import { type Chosen, isTech, labelKey, techSaid } from "../render/labels.ts";
import { threads } from "../threads.ts";
import type { Board, Element } from "../workspace.ts";
import {
  dropLane,
  headingSlide,
  laneHeading,
  layoutColumns,
  locateInColumns,
  roomInColumns,
  roomOnLaneEdge,
} from "./columns.ts";
import { placeConnectorLabels } from "./connector-labels.ts";
import { layoutFramed } from "./frames.ts";
import { layoutGraph, NODE_LINES } from "./graph.ts";
import { layoutByHand } from "./hand.ts";
import {
  BLURB_LINES,
  blurbHeight,
  CARD_W,
  type Card,
  cardHeight,
  charsFor,
  curve,
  headOf,
  KIND_H,
  labelsHeight,
  plainDetail,
  type Room,
  type Scene,
  type Seen,
  spanOf,
  type Target,
  WRAP_LINES,
  wrap,
} from "./scene.ts";
import { layoutSequence, locateInSequence } from "./sequence.ts";
import {
  dropStep,
  layoutTimeline,
  locateInTimeline,
  roomInTimeline,
  roomOnBoundary,
  stepHeading,
  stepTop,
} from "./timeline.ts";

const EMPTY: Scene = { width: 0, height: 0, bands: [], cards: [], connectors: [] };

/**
 * The board as geometry and text. `locale` is the reader's language: it names
 * lanes, rows and tooltips. `span` is the width the board has on screen, when
 * it has one: lanes that can share it out do; without it, as on paper, every
 * lane keeps its own width.
 */
export function layoutBoard(board: Board, locale: Locale = DEFAULT_LOCALE, seen?: Seen): Scene {
  const format = findFormat(board.format);
  if (!format) return EMPTY;
  const card = cardMaker(board, format, locale, typeof seen === "object" ? seen.colours : undefined);
  return byLayout(format.layout, {
    graph: () => {
      if (board.byHand) return placeConnectorLabels(layoutByHand(board, card));
      const relations = format.relations === true;
      // A board with frames stays one column: a frame is not cut across columns (S456).
      return placeConnectorLabels(
        layoutFramed(board, card, relations) ?? layoutGraph(board, card, spanOf(seen), relations),
      );
    },
    timeline: () => linked(board, layoutTimeline(board, format, card, locale, seen)),
    columns: () => linked(board, layoutColumns(board, format, card, locale, seen)),
    // Its names are placed between their lifelines already: no pass moves them.
    sequence: () => layoutSequence(board, format, card),
  });
}

/** A scene of cells with the board's links drawn between its cards, card to card. */
function linked(board: Board, scene: Scene): Scene {
  const byId = new Map(scene.cards.map((c) => [c.id, c]));
  for (const edge of board.edges) {
    const a = byId.get(edge.src);
    const b = byId.get(edge.dst);
    if (a && b) scene.connectors.push({ ...curve(a, b, edge.label), ...kindOf(edge) });
  }
  return placeConnectorLabels(scene);
}

/**
 * What a point of the scene means on this board: a cell, a slot in a lane, a place in a sequence's order, or nothing.
 * `scene`, the one the page drew, spares laying the board out again at each move of the pointer.
 */
export function locate(
  board: Board,
  x: number,
  y: number,
  moving?: string,
  seen?: Seen,
  scene?: Scene,
): Target {
  const format = findFormat(board.format);
  if (!format) return { kind: "none" };
  return byLayout<Target>(format.layout, {
    timeline: () => locateInTimeline(board, format, x, y, moving, seen),
    columns: () => locateInColumns(board, format, x, y, moving, seen),
    graph: () => ({ kind: "none" }),
    // With no card in hand, a point of a sequence means nothing: no layout for it.
    sequence: () =>
      moving
        ? locateInSequence(scene ?? layoutBoard(board, DEFAULT_LOCALE, seen), x, y, moving)
        : { kind: "none" },
  });
}

/**
 * The free room where an element added at `target` would go, so that the page
 * can offer it there; for an edge between two steps, where a column is offered.
 * Undefined where nothing is added by place: off the board, and on a flow,
 * whose elements are placed by their links.
 */
export function vacancy(board: Board, target: Target, seen?: Seen): Room | undefined {
  const format = findFormat(board.format);
  if (format?.layout === "timeline" && target.kind === "cell")
    return roomInTimeline(board, format, target.col, target.type, seen, target.lane);
  if (format?.layout === "timeline" && target.kind === "boundary")
    return roomOnBoundary(board, target.col, seen);
  if (format?.layout === "timeline" && target.kind === "step-head")
    return stepHeading(board, target.col, seen);
  if (format?.layout === "columns" && target.kind === "slot")
    return roomInColumns(board, format, target.lane, seen);
  if (format?.layout === "columns" && target.kind === "lane-edge")
    return roomOnLaneEdge(board, format, target.before, seen);
  return undefined;
}

/** The number a step of a timeline dragged by its heading would take; undefined where it is, or off a timeline. */
export function stepDrop(board: Board, x: number, from: number, seen?: Seen): number | undefined {
  return findFormat(board.format)?.layout === "timeline" ? dropStep(board, x, from, seen) : undefined;
}

/** Where a lane of a kanban dragged by its heading would land; undefined where it is, or off a kanban. */
export function laneDrop(
  board: Board,
  x: number,
  moving: string,
  seen?: Seen,
): { before?: string; x: number } | undefined {
  const format = findFormat(board.format);
  return format?.ownLanes && !format.grid ? dropLane(board, format, x, moving, seen) : undefined;
}

/** The top of a step of a timeline: where what is done to the whole step is offered. */
export function stepOf(board: Board, col: number, seen?: Seen): Room | undefined {
  return findFormat(board.format)?.layout === "timeline" ? stepTop(board, col, seen) : undefined;
}

/** The heading of a lane of a columns board: where what is done to the whole lane is offered. */
export function headingOf(board: Board, lane: string, seen?: Seen): Room | undefined {
  const format = findFormat(board.format);
  return format?.layout === "columns" ? laneHeading(board, format, lane, seen) : undefined;
}

/** Of the keys of these labels, those whose colour was chosen: a card says nothing of colours left to chance. */
function tintsOf(labels: readonly string[] | undefined, colours: Chosen): { tints?: Record<string, string> } {
  const chosen = (labels ?? []).map(labelKey).filter((key) => Object.hasOwn(colours, key));
  if (chosen.length === 0) return {};
  return { tints: Object.fromEntries(chosen.map((key) => [key, colours[key] ?? ""])) };
}

export function cardMaker(
  board: Board,
  format: Format,
  locale: Locale,
  colours: Chosen = {},
): (e: Element, x: number, y: number, w?: number) => Card {
  const openNotes = new Map<string, number>();
  for (const thread of threads(board)) {
    if (thread.target && !thread.resolved)
      openNotes.set(thread.target, (openNotes.get(thread.target) ?? 0) + 1);
  }
  const maxLines = format.layout === "graph" ? NODE_LINES : WRAP_LINES;
  return (e, x, y, w = format.look?.width ?? CARD_W) => {
    const type = findType(format, e.type);
    const lines = wrap(e.label, charsFor(w), maxLines);
    const said = blurbOf(format, e, w);
    const look = lookOf(format, type, locale, techSaid(e.labels));
    const labels = look.kind ? e.labels?.filter((l) => !isTech(l)) : e.labels;
    const head = headOf(type?.shape);
    return {
      id: e.id,
      x,
      y,
      w,
      h:
        cardHeight(lines.length) +
        head +
        (look.kind ? KIND_H : 0) +
        blurbHeight(said.blurb?.length ?? 0) +
        labelsHeight(labels),
      lines,
      ...said,
      ...look,
      ...(labels && labels.length > 0 ? { labels: [...labels] } : {}),
      ...tintsOf(labels, colours),
      fill: type?.fill ?? "#E8EEF4",
      ink: type?.ink ?? "#1F2328",
      shape: type?.shape ?? "box",
      label: oneLineOf(e.label),
      tip: tipOf(board, e, type?.label[locale] ?? e.type, locale),
      by: e.by,
      hasDetail: Boolean(e.detail),
      ...(e.detail ? { detail: e.detail } : {}),
      done: wearsDone(board, e),
      ...kinOn(board, e.id),
      notes: openNotes.get(e.id) ?? 0,
    };
  };
}

/** A card's tooltip: its ids, its kind, who added it, that it is done, and its kin. */
function tipOf(board: Board, e: Element, kind: string, locale: Locale): string {
  const w = WORDS[locale];
  return [
    [e.id, formerly(e.formerIds, locale)].filter(Boolean).join(" · "),
    kind,
    w.addedBy[e.by],
    wearsDone(board, e) && w.done,
    kinSaid(board, e.id, locale),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** What a card shows of its detail under its name, on a format that shows it: prose cut to its lines, or a list. */
function blurbOf(format: Format, e: Element, w: number): Pick<Card, "blurb" | "listed"> {
  if (!format.describes || !e.detail) return {};
  const chars = Math.floor((charsFor(w) * 13) / 11);
  const most = format.look?.blurbLines ?? BLURB_LINES;
  if (format.describes === "list") {
    const items = listOf(e.detail, chars, most);
    return items ? { blurb: items, listed: true } : {};
  }
  const said = plainDetail(e.detail);
  return said ? { blurb: wrap(said, chars, most) } : {};
}

/**
 * A detail that is a list, one item a line, each cut to the card with …; past the
 * lines a card holds, the last says how many more (T410). None when it lists nothing.
 */
function listOf(detail: string, chars: number, most: number): string[] | undefined {
  const items = detail
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (items.length === 0) return undefined;
  const cut = items.map((item) => wrap(item, chars, 1)[0] ?? "");
  return cut.length <= most ? cut : [...cut.slice(0, most - 1), `… +${cut.length - most + 1}`];
}

/**
 * What a card drawn in outline wears beyond a sticky: the tones of its kind, and its
 * kind in words, with the technologies its tech: labels say (T414): [Container: Bun, Hono].
 */
function lookOf(
  format: Format,
  type: ElementType | undefined,
  locale: Locale,
  tech: string,
): Pick<Card, "tone" | "kind"> {
  if (!format.look || !type) return {};
  const kind = type.label[locale];
  const said = tech ? `${kind}${WORDS[locale].colon} ${tech}` : kind;
  const tone = { light: type.fill, dark: type.dark ?? type.fill };
  return format.look.kinds ? { tone, kind: `[${said}]` } : { tone };
}

/** A label on one line: the name a card is heard by. */
const oneLineOf = (label: string): string => label.replace(/\s+/g, " ").trim();

export type { Band, Card, Connector, Room, Scene, Seen, Target, View } from "./scene.ts";
export { sliceDrop } from "./slice-drop.ts";
export { headingSlide };

/** What a card wears of its kin: its mark beside its id, and the story its ↳ leads to (T613). */
function kinOn(board: Board, id: string): Pick<Card, "kin" | "up"> {
  const kin = kinOf(board, id);
  const mark = kinMark(kin);
  // A task leads to its story; points gathered say the same, and lead nowhere.
  const up = kin.gathered ? undefined : kin.parent;
  return { ...(mark ? { kin: mark } : {}), ...(up ? { up } : {}) };
}
