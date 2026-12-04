/**
 * A board as an Excalidraw file (T438): its cards where the page draws them, each
 * a shape with its name inside, and each link an arrow bound to its two cards, so
 * that Excalidraw moves the arrow with the card. The file is JSON, version 2 of
 * the format; nothing in it is random, so the same board gives the same file.
 */
import { fnv1a32 } from "../hash.ts";
import { nameLines, nameWidth } from "../layout/connector-labels.ts";
import type { Band, Card, Connector, Scene } from "../layout/scene.ts";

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
 * Words written inside a shape or on an arrow, held by it: on the lines the page
 * cuts them into, and whole for Excalidraw to cut again once the shape is resized.
 */
function text(
  id: string,
  container: string,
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

function cardElements(card: Card, arrows: readonly string[], frameId: string | null): Element[] {
  const words = `${card.id}-text`;
  const shape: Element = {
    ...base(card.id, card.shape === "diamond" ? "diamond" : "rectangle", card.x, card.y, card.w, card.h),
    strokeColor: card.ink,
    backgroundColor: card.fill,
    roundness: card.shape === "sharp" || card.shape === "diamond" ? null : { type: 3 },
    boundElements: [{ id: words, type: "text" }, ...arrows.map((id) => ({ id, type: "arrow" }))],
  };
  const height = Math.round(card.lines.length * CARD_FONT * LINE_HEIGHT);
  const inside = { x: card.x + 8, y: card.y + (card.h - height) / 2, width: card.w - 16, size: CARD_FONT };
  return [shape, text(words, card.id, card.lines, card.label, inside, card.ink)].map((e) => ({
    ...e,
    frameId,
  }));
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

/**
 * The scene of a board as an Excalidraw file; the bands of one kind, if given, as frames. A column of an event
 * storming frames only when it holds a card: the last one, empty, is where the next goes.
 */
export function toExcalidraw(scene: Scene, frames?: Band["kind"]): string {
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
