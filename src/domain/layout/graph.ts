/**
 * Graph layout: a top-down layered drawing where positions follow the edges.
 *
 * A node's rank is its longest path from the sources, and a rank is drawn as one
 * layer. An edge that climbs back (a loop), or that would cross a box on its way
 * down, runs in a lane of its own to the right of every box. Deterministic: the
 * same board gives the same drawing. Ported from truepath's `layout.py`.
 */
import type { Board, Element } from "../workspace.ts";
import { across, gapOf, key, LANE, route } from "./graph-routes.ts";
import {
  CARD_W,
  type Card,
  type Connector,
  cardHeight,
  labelsHeight,
  MARGIN,
  r,
  type Scene,
} from "./scene.ts";

export const NODE_H = 72;
/** Lines of label a node of `NODE_H` holds. */
export const NODE_LINES = 3;
const GAP_X = 32;
/** The fewest layers a column of a folded flow holds. */
const BAND_LAYERS = 4;
/** Between two columns of a folded flow: room for the arrow that climbs from one to the next. */
const GUTTER = 2 * GAP_X;

type Pair = readonly [string, string];

interface Ranking {
  rank: Map<string, number>;
  back: Set<string>;
}

/** Each node's longest path from the sources, over the graph without its back edges. */
export function rankNodes(ids: readonly string[], edges: readonly Pair[]): Ranking {
  const succ = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const [a, b] of edges) succ.get(a)?.push(b);
  const state = new Map<string, "open" | "done">();
  const back = new Set<string>();

  const visit = (n: string): void => {
    state.set(n, "open");
    for (const m of succ.get(n) ?? []) {
      if (state.get(m) === "open") back.add(key(n, m));
      else if (!state.has(m)) visit(m);
    }
    state.set(n, "done");
  };

  const entered = new Set(edges.map(([, b]) => b));
  for (const id of [...ids.filter((i) => !entered.has(i)), ...ids]) {
    if (!state.has(id)) visit(id);
  }

  const forward = edges.filter(([a, b]) => !back.has(key(a, b)));
  const rank = new Map<string, number>(ids.map((id) => [id, 0]));
  for (let round = 0; round < ids.length; round++) {
    for (const [a, b] of forward) rank.set(b, Math.max(rank.get(b) ?? 0, (rank.get(a) ?? 0) + 1));
  }
  return { rank, back };
}

/**
 * The board as a top-down graph. Given the `span` the board has on screen, a
 * flow too deep for one column folds into columns side by side, read like a
 * newspaper: down one, then on at the top of the next. Without a span, as on
 * paper, it stays one column.
 */
export function layoutGraph(
  board: Board,
  card: (e: Element, x: number, y: number) => Card,
  span?: number,
  relations = false,
  sizes?: Sizes,
): Scene {
  if (board.elements.length === 0)
    return { width: 2 * MARGIN, height: 2 * MARGIN, bands: [], cards: [], connectors: [] };

  const ids = board.elements.map((e) => e.id);
  const pairs: Pair[] = board.edges.map((e) => [e.src, e.dst] as const);
  const { rank, back } = rankNodes(ids, pairs);
  const parents = new Map<string, string[]>(
    ids.map((id) => [id, pairs.filter(([a, b]) => b === id && !back.has(key(a, b))).map(([a]) => a)]),
  );

  const depth = Math.max(...rank.values());
  const layers: string[][] = [];
  for (let level = 0; level <= depth; level++) layers.push(ids.filter((id) => rank.get(id) === level));

  const x = new Map<string, number>();
  // As wide as the format draws its cards: a C4 card is wider than a sticky.
  const width = board.elements[0] ? card(board.elements[0], 0, 0).w : CARD_W;
  const widthOf = (id: string): number => sizes?.get(id)?.w ?? width;
  placeLayer(layers[0] ?? [], x, () => 0, widthOf);
  const centre = (id: string): number => (x.get(id) ?? 0) + widthOf(id) / 2;
  // Each node under the mean of all its parents, those a few layers up included: a link from
  // far above then comes down on the side its parent stands, not across the other links.
  const wanted = (id: string): number => mean((parents.get(id) ?? []).map(centre));
  for (const layer of layers.slice(1)) {
    layer.sort((a, b) => wanted(a) - wanted(b));
    placeLayer(layer, x, wanted, widthOf);
  }

  const graph: Graph = { board, card, rank, back, layers, x, relations, sizes };
  const whole = draw(graph, [[0, depth]]);
  if (span === undefined) return whole;
  // As many columns as the flow allows, each at least BAND_LAYERS deep; fewer while they overflow the window.
  for (let columns = Math.floor(layers.length / BAND_LAYERS); columns > 1; columns--) {
    const bands = fold(graph, columns, pairs);
    if (bands.length < 2) continue;
    const folded = draw(graph, bands);
    if (folded.width <= span) return folded;
  }
  return whole;
}

interface Graph {
  board: Board;
  card: (e: Element, x: number, y: number) => Card;
  rank: Map<string, number>;
  back: Set<string>;
  layers: string[][];
  /** Where each node sits in its layer, before the layers are put down. */
  x: Map<string, number>;
  /** Links are relations: one back along another is its answer. */
  relations: boolean;
  /** The nodes of a size of their own: a frame, as big as the cards it holds (S456). */
  sizes?: Sizes;
}

/** Per node, a size of its own; the others are as wide as the format's cards, and as tall as the tallest. */
export type Sizes = ReadonlyMap<string, { w: number; h: number }>;

/** Where each layer starts, down from the first: a layer is as tall as its tallest node. */
function layerTops(graph: Graph, nodeH: number, gap: number): number[] {
  const tops: number[] = [];
  let at = 0;
  for (const layer of graph.layers) {
    tops.push(at);
    at += Math.max(nodeH, ...layer.map((id) => graph.sizes?.get(id)?.h ?? nodeH)) + gap;
  }
  return tops;
}

/** A run of layers drawn as one column: the first and last ranks it holds. */
type Range = readonly [number, number];

/**
 * Cuts the layers into about `columns` runs of equal depth. A cut falls only
 * where one link alone crosses it, into the first layer under the cut, and no
 * loop climbs back over it: that link is the one arrow drawn from a column to
 * the next.
 */
function fold(graph: Graph, columns: number, pairs: readonly Pair[]): Range[] {
  const { rank, back, layers } = graph;
  const level = (id: string): number => rank.get(id) ?? 0;
  const cuttable = (after: number): boolean => {
    const over = pairs.filter(([a, b]) => {
      const [from, to] = back.has(key(a, b)) ? [level(b), level(a)] : [level(a), level(b)];
      return from <= after && to > after;
    });
    const [only] = over;
    return over.length === 1 && only !== undefined && !back.has(key(...only)) && level(only[1]) === after + 1;
  };
  const deep = Math.ceil(layers.length / columns);
  const bands: Range[] = [];
  let first = 0;
  for (let last = 0; last < layers.length - 1; last++) {
    if (last - first + 1 >= deep && cuttable(last)) {
      bands.push([first, last]);
      first = last + 1;
    }
  }
  bands.push([first, layers.length - 1]);
  return bands;
}

/** Puts the columns down left to right, each routed on its own, then the arrows from one to the next. */
function draw(graph: Graph, bands: readonly Range[]): Scene {
  const { board, card, rank, back, relations } = graph;
  const folded = bands.length > 1;
  // A folded flow leaves room above for the arrow coming in at the top of a column.
  const gap = gapOf(relations);
  const nodeH = nodeHeight(board, card);
  const rows: Rows = { top: MARGIN + (folded ? gap / 2 : 0), nodeH, tops: layerTops(graph, nodeH, gap) };
  const cards = new Map<string, Card>();
  const band = new Map<string, number>();
  const drawn = new Map<string, Connector>();
  const gutters: number[] = [];
  let origin = MARGIN;
  let reach = MARGIN;
  for (const [k, range] of bands.entries()) {
    const own = column(graph, range, origin, rows);
    for (const id of own.keys()) band.set(id, k);
    const edges = board.edges.filter((e) => own.has(e.src) && own.has(e.dst));
    const routed = route(edges, own, rank, back, relations);
    for (const c of routed.connectors) drawn.set(key(c.src, c.dst), c);
    for (const [id, c] of own) cards.set(id, c);
    reach = routed.reach;
    gutters.push(reach + GUTTER / 2);
    origin = reach + GUTTER;
  }

  for (const edge of board.edges) {
    const [s, t] = [cards.get(edge.src), cards.get(edge.dst)];
    const k = band.get(edge.src);
    if (!s || !t || k === undefined || band.get(edge.dst) === k) continue;
    drawn.set(key(edge.src, edge.dst), across(edge, s, t, gutters[k] ?? 0, gap));
  }

  const bottom = Math.max(...[...cards.values()].map((c) => c.y + c.h));
  return {
    width: Math.round(reach + MARGIN),
    height: Math.round(bottom + MARGIN + LANE),
    bands: [],
    cards: board.elements.flatMap((e) => cards.get(e.id) ?? []),
    connectors: board.edges.flatMap((e) => drawn.get(key(e.src, e.dst)) ?? []),
  };
}

/** Where the layers go down a column: from its top, a layer as tall as its tallest node. */
interface Rows {
  top: number;
  nodeH: number;
  tops: readonly number[];
}

/** The cards of the layers of one column, its left at `origin`. */
function column(graph: Graph, [from, to]: Range, origin: number, rows: Rows): Map<string, Card> {
  const { board, card, rank, layers, x } = graph;
  const ids = layers.slice(from, to + 1).flat();
  const left = Math.min(...ids.map((id) => x.get(id) ?? 0));
  const down = (id: string): number => (rows.tops[rank.get(id) ?? 0] ?? 0) - (rows.tops[from] ?? 0);
  const own = new Map<string, Card>();
  for (const e of board.elements.filter((e) => ids.includes(e.id))) {
    const placed = card(e, r((x.get(e.id) ?? 0) - left + origin), rows.top + down(e.id));
    own.set(e.id, { ...placed, h: rows.nodeH, ...graph.sizes?.get(e.id) });
  }
  return own;
}

/**
 * Every node is as tall as the one that says the most under its name (its kind,
 * its description) or above it (a person's head), so the rows stay even.
 */
export function nodeHeight(board: Board, card: Graph["card"]): number {
  const extra = (e: Element): number => {
    const c = card(e, 0, 0);
    return c.h - cardHeight(c.lines.length) - labelsHeight(e.labels);
  };
  return (
    NODE_H +
    Math.max(0, ...board.elements.map(extra)) +
    Math.max(0, ...board.elements.map((e) => labelsHeight(e.labels)))
  );
}

/** Left to right at the wanted centres, pushed apart, then shifted back to the wanted mean. */
function placeLayer(
  layer: readonly string[],
  x: Map<string, number>,
  want: (id: string) => number,
  widthOf: (id: string) => number,
): void {
  if (layer.length === 0) return;
  const lefts: number[] = [];
  let right = Number.NEGATIVE_INFINITY;
  for (const id of layer) {
    const at = Math.max(want(id) - widthOf(id) / 2, right + GAP_X);
    lefts.push(at);
    right = at + widthOf(id);
  }
  const shift = mean(layer.map((id, k) => want(id) - ((lefts[k] ?? 0) + widthOf(id) / 2)));
  layer.forEach((id, k) => {
    x.set(id, (lefts[k] ?? 0) + shift);
  });
}

function mean(values: readonly number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length;
}
