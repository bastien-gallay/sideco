/**
 * Frames on a graph (S456): a card that holds others (a C4 system its containers, `Format` `frames`)
 * is drawn round them. Its cards are laid out on their own first; the frame then stands in the
 * diagram as one node of that size, and they are put down inside it. One level: a card inside a
 * frame frames nothing. Not the frame `render/frame.ts` draws round an export: a card, here.
 *
 * A link that crosses a frame goes on to its card (T487): it comes in through a port in the middle
 * of the frame's top, and goes out through one at its foot. Inside, a port is routed as one more
 * card, above the frame's cards or under them, so a card in the way is gone round in a lane of the
 * frame's own; outside, the frame is the end of the link, each link keeping its own name.
 */
import { frames, parentOf } from "../parent.ts";
import type { Board, Element } from "../workspace.ts";
import { layoutGraph, rankNodes, type Sizes } from "./graph.ts";
import { carryOn, gapOf, key, LANE, route } from "./graph-routes.ts";
import { type Card, type Connector, FRAME_HEAD, MARGIN, type Scene } from "./scene.ts";

type Make = (e: Element, x: number, y: number) => Card;
type Edge = Board["edges"][number];
type Up = (id: string) => string;

/** Room under the rail of a link that goes out, for its name, above the frame's foot. */
const NAME_ROOM = 24;

/** One frame's inside: its cards laid out alone, and the links that cross its edge, in and out. */
interface Inside {
  /** Its cards and its size; its links are routed again, with those that cross its edge. */
  scene: Scene;
  edges: Edge[];
  rank: Map<string, number>;
  back: Set<string>;
  /** The links that go through its top onto a card inside, and through its foot from one. */
  ins: Edge[];
  outs: Edge[];
  /** Between the head and the first cards, room for the rail of a link that comes in. */
  top: number;
  /** Under the last cards, room for the rail of a link that goes out. */
  bottom: number;
}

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
  const up: Up = (id) => inside.get(id) ?? id;
  const crossing = board.edges.filter((e) => up(e.src) !== up(e.dst));
  const outer: Board = {
    ...board,
    elements: board.elements.filter((e) => !inside.has(e.id)),
    edges: byFrame(crossing, up),
  };
  // Outside, a link down reaches a frame on the middle of its top, or leaves it from the middle of its foot;
  // one that climbs back reaches its side, and stops on the frame.
  const { back } = rankNodes(
    outer.elements.map((e) => e.id),
    outer.edges.map((e) => [e.src, e.dst] as const),
  );
  const down = (e: Edge): boolean => up(e.src) === up(e.dst) || !back.has(key(up(e.src), up(e.dst)));
  const insides = new Map<string, Inside>();
  for (const frame of new Set(inside.values()))
    insides.set(frame, insideFrame(board, frame, { inside, down, card, relations }));
  const sizes: Sizes = new Map([...insides].map(([id, i]) => [id, sizeOf(id, i, relations)]));
  const scene = layoutGraph(outer, card, undefined, relations, sizes);
  return putInside(board, scene, insides, relations, up);
}

interface Seen {
  inside: ReadonlyMap<string, string>;
  down: (e: Edge) => boolean;
  card: Make;
  relations: boolean;
}

/** A frame's cards laid out alone, the links between them, and those that cross its edge. */
function insideFrame(board: Board, frame: string, { inside, down, card, relations }: Seen): Inside {
  const elements = board.elements.filter((e) => inside.get(e.id) === frame);
  const edges = board.edges.filter((e) => inside.get(e.src) === frame && inside.get(e.dst) === frame);
  const scene = layoutGraph({ ...board, elements, edges }, card, undefined, relations);
  const { rank, back } = rankNodes(
    elements.map((e) => e.id),
    edges.map((e) => [e.src, e.dst] as const),
  );
  const ins = board.edges.filter(
    (e) => inside.get(e.dst) === frame && inside.get(e.src) !== frame && down(e),
  );
  const outs = board.edges.filter(
    (e) => inside.get(e.src) === frame && inside.get(e.dst) !== frame && down(e),
  );
  const gap = gapOf(relations);
  const top = ins.length > 0 ? Math.max(0, gap - FRAME_HEAD) : 0;
  const bottom = outs.length > 0 ? Math.max(0, gap / 2 + NAME_ROOM - MARGIN - LANE) : 0;
  return { scene, edges, rank, back, ins, outs, top, bottom };
}

/** As wide as its cards and the lanes of its links, as tall as its head, its cards and their rails. */
function sizeOf(id: string, inside: Inside, relations: boolean): { w: number; h: number } {
  const h = FRAME_HEAD + inside.top + inside.scene.height - MARGIN + inside.bottom;
  const tried = routeInside(id, inside, { x: 0, y: 0, w: inside.scene.width, h }, relations);
  return { w: Math.max(inside.scene.width, Math.round(tried.reach + MARGIN)), h };
}

type Rect = Pick<Card, "x" | "y" | "w" | "h">;

/** The cards of a frame where it stands. */
function cardsAt(inside: Inside, at: Rect): Map<string, Card> {
  const dy = at.y + FRAME_HEAD + inside.top - MARGIN;
  return new Map(inside.scene.cards.map((k) => [k.id, { ...k, x: k.x + at.x, y: k.y + dy }]));
}

/** Where a link crosses a frame's edge: a point, routed as a card is. */
const point = (id: string, x: number, y: number): Card => ({
  id,
  x,
  y,
  w: 0,
  h: 0,
  lines: [],
  fill: "",
  ink: "",
  shape: "box",
  label: "",
  tip: "",
  by: "agent",
  hasDetail: false,
  done: false,
  notes: 0,
});

/** A link's part inside a frame: the link, the side it crosses the edge on, and its route there. */
interface Part {
  edge: Edge;
  side: "in" | "out";
  connector: Connector;
}

/**
 * The links of a frame's inside, and those that cross its edge, routed together. A link from outside
 * comes in at a port in the middle of the frame's top, and goes out at one in the middle of its foot;
 * one between the frame and its own card, at a port of its own, under the head or on the foot, above
 * or under its card: it is not taken for one of the others.
 */
function routeInside(id: string, inside: Inside, at: Rect, relations: boolean) {
  const cards = cardsAt(inside, at);
  const rank = new Map(inside.rank);
  const foot = Math.max(0, ...inside.rank.values()) + 1;
  const middle = at.x + at.w / 2;
  const centre = (card: string): number => {
    const c = cards.get(card);
    return c ? c.x + c.w / 2 : middle;
  };
  const port = (name: string, x: number, y: number, level: number): string => {
    const pid = `${id}\u0000${name}`;
    cards.set(pid, point(pid, x, y));
    rank.set(pid, level);
    return pid;
  };
  const sides = [
    ...inside.edges.map((e) => ({ edge: e, side: "in" as const, routed: e })),
    ...inside.ins.map((e) => {
      const own = e.src === id;
      const src = own
        ? port(`in:${e.dst}`, centre(e.dst), at.y + FRAME_HEAD, -1)
        : port("in", middle, at.y, -1);
      return { edge: e, side: "in" as const, routed: { ...e, src } };
    }),
    ...inside.outs.map((e) => {
      const own = e.dst === id;
      const dst = own
        ? port(`out:${e.src}`, centre(e.src), at.y + at.h, foot)
        : port("out", middle, at.y + at.h, foot);
      return { edge: e, side: "out" as const, routed: { ...e, dst } };
    }),
  ];
  const routed = route(
    sides.map((s) => s.routed),
    cards,
    rank,
    inside.back,
    relations,
  );
  const parts: Part[] = sides.flatMap(({ edge, side }, k) => {
    const connector = routed.connectors[k];
    return connector ? [{ edge, side, connector: { ...connector, src: edge.src, dst: edge.dst } }] : [];
  });
  return { parts, reach: routed.reach, cards };
}

/**
 * The links between the frames and the cards outside, one for each pair of ends: the longest name
 * of those it stands for, so that the layout leaves room for each of them.
 */
function byFrame(crossing: readonly Edge[], up: Up): Edge[] {
  const pairs = new Map<string, Edge>();
  for (const e of crossing) {
    const [src, dst] = [up(e.src), up(e.dst)];
    const k = key(src, dst);
    const kept = pairs.get(k);
    if (!kept || (e.label ?? "").length > (kept.label ?? "").length) pairs.set(k, { ...e, src, dst });
  }
  return [...pairs.values()];
}

/** A link's parts: out of its frame, between the frames, into its frame; each there when it is drawn. */
interface Parts {
  out?: Connector;
  between?: Connector;
  in?: Connector;
}

/** The frames first, their cards over them, and each link drawn from its card to its card. */
function putInside(
  board: Board,
  scene: Scene,
  insides: ReadonlyMap<string, Inside>,
  relations: boolean,
  up: Up,
): Scene {
  const frames: Card[] = [];
  const cards: Card[] = [];
  const between = new Map(scene.connectors.map((c) => [key(c.src, c.dst), c]));
  const parts = new Map<Edge, Parts>(
    board.edges.map((e) => [e, { between: between.get(key(up(e.src), up(e.dst))) }]),
  );
  for (const c of scene.cards) {
    const inside = insides.get(c.id);
    if (!inside) {
      cards.push(c);
      continue;
    }
    frames.push({ ...c, frame: true });
    const routed = routeInside(c.id, inside, c, relations);
    cards.push(...inside.scene.cards.flatMap((k) => routed.cards.get(k.id) ?? []));
    for (const { edge, side, connector } of routed.parts)
      parts.set(edge, { ...parts.get(edge), [side]: connector });
  }
  const connectors = board.edges.flatMap((e) => joined(e, parts.get(e) ?? {}));
  return { ...scene, cards: [...frames, ...cards], connectors };
}

/** A link from its card to its card: its parts joined where they meet, named where it is its own. */
function joined(e: Edge, { out, between, in: into }: Parts): Connector[] {
  const drawn = [out, between, into].filter((c): c is Connector => c !== undefined);
  const [first] = drawn;
  if (!first) return [];
  const named = into ?? out ?? first;
  const d = drawn.map((c) => c.d).reduce(carryOn);
  return [{ ...first, ...named, src: e.src, dst: e.dst, d, label: e.label }];
}
