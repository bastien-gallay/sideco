/**
 * SPIKE T431, not to merge: cards inside a card that sizes to them. A card
 * labelled `in:Y1` sits inside Y1. Each group is laid out on its own first,
 * then stands in its parent's layout as one node of that size.
 */
import type { Board, Element } from "../workspace.ts";
import { layoutGraph } from "./graph.ts";
import { type Band, type Card, type Connector, MARGIN, type Scene } from "./scene.ts";

/** Room at the head of a frame for its own name. */
const HEAD = 48;

const parentOf = (e: Element): string | undefined => e.labels?.find((l) => l.startsWith("in:"))?.slice(3);

/** Moves an SVG path of M, L, H, V and C commands, absolute. */
function shift(d: string, dx: number, dy: number): string {
  return d
    .replace(/([MLHVC])([^MLHVC]*)/g, (_, cmd: string, args: string) => {
      const n = args
        .trim()
        .split(/[\s,]+/)
        .filter(Boolean)
        .map(Number);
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

export function layoutGrouped(
  board: Board,
  card: (e: Element, x: number, y: number) => Card,
  relations: boolean,
): Scene {
  const kids = new Map<string, Element[]>();
  for (const e of board.elements) {
    const p = parentOf(e);
    if (p && board.elements.some((o) => o.id === p)) kids.set(p, [...(kids.get(p) ?? []), e]);
  }
  if (kids.size === 0) return layoutGraph(board, card, undefined, relations);
  const inside = new Map<string, string>();
  for (const [p, es] of kids) for (const e of es) inside.set(e.id, p);

  const inner = new Map<string, Scene>();
  const sizes = new Map<string, { w: number; h: number }>();
  for (const [p, es] of kids) {
    const ids = new Set(es.map((e) => e.id));
    const sub: Board = {
      ...board,
      elements: es,
      edges: board.edges.filter((e) => ids.has(e.src) && ids.has(e.dst)),
    };
    const scene = layoutGraph(sub, card, undefined, relations);
    inner.set(p, scene);
    sizes.set(p, { w: scene.width, h: scene.height + HEAD - MARGIN });
  }

  // Outside, a link to a card inside goes to its frame.
  const up = (id: string): string => inside.get(id) ?? id;
  const seen = new Set<string>();
  const edges = board.edges.flatMap((e) => {
    const [src, dst] = [up(e.src), up(e.dst)];
    const k = `${src}>${dst}`;
    if (src === dst || seen.has(k)) return [];
    seen.add(k);
    return [{ ...e, src, dst }];
  });
  const outer: Board = { ...board, elements: board.elements.filter((e) => !inside.has(e.id)), edges };
  const scene = layoutGraph(outer, card, undefined, relations, sizes);

  const cards: Card[] = [];
  const frames: Band[] = [];
  const connectors: Connector[] = [...scene.connectors];
  for (const c of scene.cards) {
    const s = inner.get(c.id);
    // A frame, not a card: drawn under the links, its inside shows through.
    if (!s) {
      cards.push(c);
      continue;
    }
    frames.push({ kind: "frame", id: c.id, label: `${c.label} [${c.lines.at(-1) ?? ""}]`, x: c.x, y: c.y, w: c.w, h: c.h });
    const [dx, dy] = [c.x, c.y + HEAD - MARGIN];
    for (const k of s.cards) cards.push({ ...k, x: k.x + dx, y: k.y + dy });
    for (const k of s.connectors)
      connectors.push({ ...k, d: shift(k.d, dx, dy), labelX: k.labelX + dx, labelY: k.labelY + dy });
  }
  return { ...scene, bands: [...frames, ...scene.bands], cards, connectors };
}
