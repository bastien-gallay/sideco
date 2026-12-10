/**
 * A board as an Excalidraw file (T438): its cards where the page draws them, each
 * a shape with its name inside, and each link an arrow bound to its two cards, so
 * that Excalidraw moves the arrow with the card. The file is JSON, version 2 of
 * the format; nothing in it is random, so the same board gives the same file.
 */
import { fnv1a32 } from "../hash.ts";
import { LABEL_CHAR_W, nameLines, nameWidth } from "../layout/connector-labels.ts";
import {
  type Band,
  type Card,
  type Connector,
  drawnShort,
  pileSize,
  type Scene,
  SHEET_STEP,
  sheetCount,
  sheetsOf,
} from "../layout/scene.ts";

type Point = [number, number];
type Element = Record<string, unknown> & { id: string };
/** Where words go: their left edge, their top, their width, and the size the page writes them in. */
interface Box {
  x: number;
  y: number;
  width: number;
  size: number;
}

/** The size the page writes a card's name in, and a link's. */
const CARD_FONT = 13;
const LINK_FONT = 11;
const LINE_HEIGHT = 1.25;
/** Helvetica: the cards read as the page's, not hand-drawn. */
const FONT_FAMILY = 2;
const INK = "#1e1e1e";
const MUTED = "#59636E";

/** What every element carries, whatever it is. */
function base(id: string, type: string, x: number, y: number, width: number, height: number): Element {
  return {
    id,
    type,
    x,
    y,
    width,
    height,
    angle: 0,
    strokeColor: INK,
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 1,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    // Excalidraw draws each element from a seed: one from the id keeps the file the same from one export to the next.
    seed: fnv1a32(id),
    version: 1,
    versionNonce: fnv1a32(`${id}/nonce`),
    isDeleted: false,
    boundElements: null,
    updated: 1,
    link: null,
    locked: false,
  };
}

/**
 * Words written inside a shape or on an arrow, held by it, or free: on the lines the
 * page cuts them into, and whole for Excalidraw to cut again once the shape is resized.
 */
function text(
  id: string,
  container: string | null,
  lines: readonly string[],
  whole: string,
  at: Box,
  ink: string,
): Element {
  const height = Math.round(lines.length * at.size * LINE_HEIGHT);
  return {
    ...base(id, "text", at.x, at.y, at.width, height),
    strokeColor: ink,
    text: lines.join("\n"),
    originalText: whole,
    fontSize: at.size,
    fontFamily: FONT_FAMILY,
    textAlign: "center",
    verticalAlign: "middle",
    containerId: container,
    lineHeight: LINE_HEIGHT,
    autoResize: true,
  };
}

/**
 * Behind the top of a pile (T669), a sheet for each card under it, a few at most, as the svg and the page lay
 * them: past four, the last sheet dotted and the count of the pile at its foot (T461).
 */
function sheets(card: Card): Element[] {
  const sheetsLaid = sheetCount(card.pile);
  const short = drawnShort(card.pile);
  const laid = Array.from({ length: sheetsLaid }, (_, i): Element => {
    const at = (sheetsLaid - i) * SHEET_STEP;
    return {
      ...base(`${card.id}-sheet-${i + 1}`, "rectangle", card.x + at, card.y + at, card.w, card.h),
      backgroundColor: card.fill,
      strokeColor: "#00000040",
      ...(short && i === 0 ? { strokeStyle: "dotted" } : {}),
      roundness: card.shape === "sharp" ? null : { type: 3 },
    };
  });
  if (!short) return laid;
  const out = sheetsOf(card.pile);
  const size = { x: card.x + card.w + out - 18, y: card.y + card.h + out - 18, width: 24, size: 12 };
  const count = `×${pileSize(card.pile)}`;
  return [...laid, text(`${card.id}-pile-count`, null, [count], count, size, INK)];
}

function cardElements(card: Card, arrows: readonly string[], frameId: string | null): Element[] {
  const words = `${card.id}-text`;
  const shape: Element = {
    ...base(card.id, card.shape === "diamond" ? "diamond" : "rectangle", card.x, card.y, card.w, card.h),
    strokeColor: card.frame ? card.fill : card.ink,
    // A frame round its cards (S456) is open inside, its outline dashed, its name at its head.
    backgroundColor: card.frame ? "transparent" : card.fill,
    ...(card.frame ? { strokeStyle: "dashed" } : {}),
    roundness: card.shape === "sharp" || card.shape === "diamond" ? null : { type: 3 },
    boundElements: [{ id: words, type: "text" }, ...arrows.map((id) => ({ id, type: "arrow" }))],
  };
  // Under its name, its detail where the svg writes it (T681): a C4 description, a class's properties; not
  // in a frame's head, which holds its name only. One text, bound to the card: Excalidraw centres it there
  // again when it opens the file, and lays the whole detail out again from it when the card is resized.
  const blurb = card.frame ? [] : (card.blurb ?? []);
  const lines = [...card.lines, ...blurb];
  const whole = blurb.length > 0 && card.detail ? `${card.label}\n${card.detail}` : card.label;
  const height = Math.round(lines.length * CARD_FONT * LINE_HEIGHT);
  const top = card.frame ? 8 : (card.h - height) / 2;
  const inside = { x: card.x + 8, y: card.y + top, width: card.w - 16, size: CARD_FONT };
  // A pile is one group (T669): its sheets move with its top.
  const groupIds = card.pile ? [`pile-${card.id}`] : [];
  return [...sheets(card), shape, text(words, card.id, lines, whole, inside, card.ink)].map((e) => ({
    ...e,
    groupIds,
    frameId,
  }));
}

/**
 * A sequence's messages (T585) are cards drawn as arrows: Excalidraw has no such card, so each is the arrow it
 * draws, on the board's frame, its name with it.
 */
function arrowsAsLinks(scene: Scene): Scene {
  const links = scene.cards.flatMap((c): Connector[] => {
    if (!c.arrow) return [];
    const points = pathPoints(c.arrow.d).map(([x, y], i) => `${i === 0 ? "M" : "L"} ${c.x + x} ${c.y + y}`);
    return [
      {
        src: c.arrow.from,
        dst: c.arrow.to,
        d: points.join(" "),
        label: c.label,
        labelX: c.x + c.arrow.nameX,
        labelY: c.y + c.arrow.nameY,
        ...(c.arrow.dashed ? { dashed: true } : {}),
      },
    ];
  });
  return {
    ...scene,
    cards: scene.cards.filter((c) => !c.arrow),
    connectors: [...scene.connectors, ...links],
  };
}

/** The corners of an SVG path as the layouts write it (M, L, H, V, C): a curve keeps its end. */
export function pathPoints(d: string): Point[] {
  const points: Point[] = [];
  let at: Point = [0, 0];
  for (const [, command, args] of d.matchAll(/([MLHVC])([^MLHVC]*)/g)) {
    const n = (args ?? "")
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (command === "H") at = [n[0] ?? at[0], at[1]];
    else if (command === "V") at = [at[0], n[0] ?? at[1]];
    else at = [n.at(-2) ?? at[0], n.at(-1) ?? at[1]];
    points.push(at);
  }
  return points;
}

function arrowElements(c: Connector, id: string): Element[] {
  const points = pathPoints(c.d);
  const [x0, y0] = points[0] ?? [0, 0];
  const relative = points.map(([x, y]): Point => [x - x0, y - y0]);
  const xs = [0, ...relative.map(([x]) => x)];
  const ys = [0, ...relative.map(([, y]) => y)];
  const words = `${id}-text`;
  const arrow: Element = {
    ...base(id, "arrow", x0, y0, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)),
    points: relative,
    lastCommittedPoint: null,
    startBinding: { elementId: c.src, focus: 0, gap: 4 },
    endBinding: { elementId: c.dst, focus: 0, gap: 4 },
    startArrowhead: null,
    endArrowhead: c.undirected ? null : "arrow",
    elbowed: false,
    boundElements: c.label ? [{ id: words, type: "text" }] : null,
  };
  if (!c.label) return [arrow];
  // Where the page writes it: from labelX, its first line on the baseline labelY.
  const lines = nameLines(c.label);
  const on = { x: c.labelX, y: c.labelY - LINK_FONT, width: nameWidth(c.label), size: LINK_FONT };
  return [arrow, text(words, id, lines, c.label, on, MUTED)];
}

/**
 * The bands that become frames (T439): a lane, a column, a slice. A card lies in the one its middle lies in;
 * a card may be in one frame alone, so a story map frames its slices, its backbone above them.
 */
const holds = (band: Band, card: Card): boolean => {
  const [x, y] = [card.x + card.w / 2, card.y + card.h / 2];
  return x >= band.x && x < band.x + band.w && y >= band.y && y < band.y + band.h;
};

const frameId = (band: Band): string => `frame-${band.kind}-${band.id}`;

function frameElement(band: Band): Element {
  return {
    ...base(frameId(band), "frame", band.x, band.y, band.w, band.h),
    name: band.label,
  };
}

/** The room left above each slice of a story map, for its name: Excalidraw writes a frame's name over its top edge (T441). */
const SLICE_GAP = 24;

/** A story map's slices set apart: whatever lies at or below a slice's top goes down by a gap for each such slice. */
function spread(scene: Scene): Scene {
  const tops = scene.bands.filter((b) => b.kind === "slice").map((b) => b.y);
  const dy = (y: number) => y + SLICE_GAP * tops.filter((top) => top <= y).length;
  const path = (d: string) =>
    pathPoints(d)
      .map(([x, y], k) => `${k === 0 ? "M" : "L"}${x} ${dy(y)}`)
      .join(" ");
  return {
    ...scene,
    cards: scene.cards.map((c) => ({ ...c, y: dy(c.y) })),
    bands: scene.bands.map((b) => ({ ...b, y: dy(b.y) })),
    connectors: scene.connectors.map((c) => ({ ...c, d: path(c.d), labelY: dy(c.labelY) })),
  };
}

const AXIS_NAME_FONT = 12;
const AXIS_BOUND_FONT = 11;
/** How wide words are written at a size, near enough: a link's name's measure, scaled. */
const widthOf = (words: string, size: number): number =>
  Math.ceil((words.length * LABEL_CHAR_W * size) / LINK_FONT);
/** How far an axis's ends stand in from the ends of its band, as on the page. */
const AXIS_INSET = 8;

/**
 * An axis of a plan as the page draws it (T441): an arrow the way it grows, up or to the right, along the inner
 * side of its band, and beside it its name in the middle and the words of its two ends where they are; up the
 * side, the words turned to read along it.
 */
function axisElements(band: Band): Element[] {
  const up = band.id === "y";
  const length = up ? band.h : band.w;
  /** The point `s` along the axis from its low end, `across` from its outer edge. */
  const at = (s: number, across: number): Point =>
    up ? [band.x + across, band.y + band.h - s] : [band.x + s, band.y + band.h - across];
  const id = `axis-${band.id}`;
  const words = (
    key: string,
    said: string | undefined,
    size: number,
    s: (width: number) => number,
  ): Element[] => {
    if (!said) return [];
    const [width, height] = [widthOf(said, size), Math.round(size * LINE_HEIGHT)];
    const [cx, cy] = at(s(width), height / 2 + 2);
    const box = { x: cx - width / 2, y: cy - height / 2, width, size };
    return [{ ...text(`${id}-${key}`, null, [said], said, box, MUTED), angle: up ? (3 * Math.PI) / 2 : 0 }];
  };
  const inner = (up ? band.w : band.h) - 6;
  const [[x0, y0], [x1, y1]] = [at(AXIS_INSET, inner), at(length - AXIS_INSET, inner)];
  const arrow: Element = {
    ...base(id, "arrow", x0, y0, Math.abs(x1 - x0), Math.abs(y1 - y0)),
    strokeColor: MUTED,
    points: [
      [0, 0],
      [x1 - x0, y1 - y0],
    ],
    lastCommittedPoint: null,
    startBinding: null,
    endBinding: null,
    startArrowhead: null,
    endArrowhead: "arrow",
    elbowed: false,
  };
  return [
    arrow,
    ...words("name", band.label, AXIS_NAME_FONT, () => length / 2),
    ...words("low", band.low, AXIS_BOUND_FONT, (width) => AXIS_INSET + width / 2),
    ...words("high", band.high, AXIS_BOUND_FONT, (width) => length - AXIS_INSET - width / 2),
  ];
}

/**
 * The scene of a board as an Excalidraw file; the bands of one kind, if given, as frames, and a plan's axes. A
 * column of an event storming frames only when it holds a card: the last one, empty, is where the next goes.
 */
export function toExcalidraw(laid: Scene, frames?: Band["kind"]): string {
  const scene = arrowsAsLinks(frames === "slice" ? spread(laid) : laid);
  const arrowId = (c: Connector) => `${c.src}->${c.dst}`;
  const arrowsOf = (card: string) =>
    scene.connectors.filter((c) => c.src === card || c.dst === card).map(arrowId);
  const bands = scene.bands.filter(
    (b) => b.kind === frames && (b.kind !== "step" || scene.cards.some((c) => holds(b, c))),
  );
  const frameOf = (card: Card) => {
    const band = bands.find((b) => holds(b, card));
    return band ? frameId(band) : null;
  };
  const elements = [
    ...scene.cards.flatMap((card) => cardElements(card, arrowsOf(card.id), frameOf(card))),
    ...scene.connectors.flatMap((c) => arrowElements(c, arrowId(c))),
    ...bands.map(frameElement),
    ...scene.bands.filter((b) => b.kind === "axis").flatMap(axisElements),
  ];
  const file = {
    type: "excalidraw",
    version: 2,
    source: "sideco",
    elements,
    appState: { viewBackgroundColor: "#ffffff", gridSize: null },
    files: {},
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}
