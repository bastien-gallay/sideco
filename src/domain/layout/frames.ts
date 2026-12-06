/**
 * Frames on a graph (S456): a card that holds others (a C4 system its containers, `Format` `frames`)
 * is drawn round them. Its cards are laid out on their own first; the frame then stands in the
 * diagram as one node of that size, and they are put down inside it. A link from outside to a card
 * inside is drawn to the frame, each under its own ends and its own name. One level: a card inside
 * a frame frames nothing. Not the frame `render/frame.ts` draws round an export: a card, here.
 */
import { frames, parentOf } from "../parent.ts";
import type { Board, Element } from "../workspace.ts";
import { layoutGraph, type Sizes } from "./graph.ts";
import { key } from "./graph-routes.ts";
import { type Card, type Connector, FRAME_HEAD, MARGIN, type Scene } from "./scene.ts";

type Make = (e: Element, x: number, y: number) => Card;
type Edge = Board["edges"][number];

/** From a frame's top to where the layout of its cards starts: its head, less the margin that layout keeps. */
const INSET = FRAME_HEAD - MARGIN;

/** Each card inside a frame, by its frame. */
function insideOf(board: Board): Map<string, string> {
  const inside = new Map<string, string>();
  for (const e of board.elements) {
    const parent = parentOf(board, e);
    if (parent && frames(board, parent, e)) inside.set(e.id, parent.id);
  }
  return inside;
}

/** The board as a graph, its frames round their cards; undefined when it has none. */
export function layoutFramed(board: Board, card: Make, relations: boolean): Scene | undefined {
  const inside = insideOf(board);
  if (inside.size === 0) return undefined;
  const inner = new Map<string, Scene>();
  for (const frame of new Set(inside.values())) {
    const elements = board.elements.filter((e) => inside.get(e.id) === frame);
    const edges = board.edges.filter((e) => inside.get(e.src) === frame && inside.get(e.dst) === frame);
    inner.set(frame, layoutGraph({ ...board, elements, edges }, card, undefined, relations));
  }
  const sizes: Sizes = new Map([...inner].map(([id, s]) => [id, { w: s.width, h: s.height + INSET }]));
  // A link between two cards of one frame is drawn in it; one between a frame and its own card, not yet (T487).
  const up = (id: string): string => inside.get(id) ?? id;
  const crossing = board.edges.filter((e) => up(e.src) !== up(e.dst));
  const outer: Board = {
    ...board,
    elements: board.elements.filter((e) => !inside.has(e.id)),
    edges: byFrame(crossing, up),
  };
  const scene = layoutGraph(outer, card, undefined, relations, sizes);
  return putInside(scene, inner, crossing, up);
}

/**
 * The links between the frames and the cards outside, one for each pair of ends: the longest name
 * of those it stands for, so that the layout leaves room for each of them.
 */
function byFrame(crossing: readonly Edge[], up: (id: string) => string): Edge[] {
  const pairs = new Map<string, Edge>();
  for (const e of crossing) {
    const [src, dst] = [up(e.src), up(e.dst)];
    const k = key(src, dst);
    const kept = pairs.get(k);
    if (!kept || (e.label ?? "").length > (kept.label ?? "").length) pairs.set(k, { ...e, src, dst });
  }
  return [...pairs.values()];
}

/** The frames first, their cards over them, and each crossing link drawn on the path of its ends. */
function putInside(
  scene: Scene,
  inner: ReadonlyMap<string, Scene>,
  crossing: readonly Edge[],
  up: (id: string) => string,
): Scene {
  const frames: Card[] = [];
  const cards: Card[] = [];
  const connectors: Connector[] = [];
  for (const c of scene.cards) {
    const s = inner.get(c.id);
    if (!s) {
      cards.push(c);
      continue;
    }
    frames.push({ ...c, frame: true });
    const dx = c.x;
    const dy = c.y + INSET;
    for (const k of s.cards) cards.push({ ...k, x: k.x + dx, y: k.y + dy });
    for (const k of s.connectors)
      connectors.push({ ...k, d: shift(k.d, dx, dy), labelX: k.labelX + dx, labelY: k.labelY + dy });
  }
  const drawn = new Map(scene.connectors.map((c) => [key(c.src, c.dst), c]));
  for (const e of crossing) {
    const path = drawn.get(key(up(e.src), up(e.dst)));
    if (path) connectors.push({ ...path, src: e.src, dst: e.dst, label: e.label });
  }
  return { ...scene, cards: [...frames, ...cards], connectors };
}

/** An SVG path of absolute M, L, H and V commands, as graph-routes.ts draws them, moved by `dx`, `dy`. */
function shift(d: string, dx: number, dy: number): string {
  return d
    .replace(/([MLHV])([^MLHV]*)/g, (_, cmd: string, args: string) => {
      const n = args.trim().split(/\s+/).map(Number);
      const moved =
        cmd === "H"
          ? n.map((v) => v + dx)
          : cmd === "V"
            ? n.map((v) => v + dy)
            : n.map((v, i) => v + (i % 2 ? dy : dx));
      return `${cmd}${moved.join(" ")} `;
    })
    .trim();
}
