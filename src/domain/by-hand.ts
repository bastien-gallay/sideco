/**
 * A diagram placed by hand (S344): what `place` and `placing` decide, and the
 * place a card added by hand takes. Read by `decide`; nothing here changes the board.
 *
 * Once by hand, every card has a place of its own, so that a link drawn later
 * moves none. Going back to the links keeps those places for the way back; a
 * card added meanwhile takes, by hand, the place the links gave it.
 */
import type { Command } from "./commands.ts";
import type { BoardEvent, Point } from "./events.ts";
import type { Format } from "./formats.ts";
import { requireDiagram, requireElement } from "./guards.ts";
import { DEFAULT_LOCALE } from "./i18n.ts";
import { GAP_X, near } from "./layout/hand.ts";
import { layoutBoard } from "./layout/index.ts";
import type { Pair } from "./model.ts";
import { framesOf } from "./parent.ts";
import type { Board, Element } from "./workspace.ts";

type Placed = Extract<BoardEvent, { event: "ElementPlaced" }>;

export function place(board: Board, format: Format, cmd: Extract<Command, { kind: "place" }>): BoardEvent[] {
  requireDiagram(format, PLACES_ITSELF);
  const given = new Set(cmd.cards.map((spot) => requireElement(board, spot.id).id));
  const events: BoardEvent[] = board.byHand ? [] : goingByHand(board, given, cmd.span);
  for (const spot of cmd.cards) {
    const el = requireElement(board, spot.id);
    if (el.at?.x !== spot.x || el.at?.y !== spot.y || !board.byHand)
      events.push({ event: "ElementPlaced", board: board.id, id: el.id, at: { x: spot.x, y: spot.y } });
  }
  return events;
}

export function placing(
  board: Board,
  format: Format,
  cmd: Extract<Command, { kind: "placing" }>,
): BoardEvent[] {
  requireDiagram(format, PLACES_ITSELF);
  if ((board.byHand === true) === cmd.byHand) return [];
  return cmd.byHand
    ? goingByHand(board, new Set(), cmd.span)
    : [{ event: "BoardPlacing", board: board.id, byHand: false }];
}

const PLACES_ITSELF = "place their cards themselves: place works on a diagram";

/** How far aside, in card widths each way, a card put on a link is tried before its usual place. */
const ASIDE = [0, 1, -1, 2, -2, 3, -3];

/**
 * Where a card added by hand goes: put on a link (T683), at its middle, else beside it on that line where it is
 * free; otherwise under the card it comes from, the link's start for one put on a link, at the first free place.
 */
export function placeAdded(board: Board, added: Element, from?: string, on?: Pair): Placed | undefined {
  if (!board.byHand) return undefined;
  const origin = from ?? on?.src;
  const edges = origin ? [...board.edges, { src: origin, dst: added.id, by: added.by }] : board.edges;
  const scene = layoutBoard({ ...board, elements: [...board.elements, added], edges });
  const card = scene.cards.find((c) => c.id === added.id);
  if (!card) return undefined;
  const placed = (at: Point): Placed => ({
    event: "ElementPlaced",
    board: board.id,
    id: added.id,
    at: whole(at),
  });
  const [a, b] = on ? [on.src, on.dst].map((id) => scene.cards.find((c) => c.id === id)) : [];
  if (!a || !b) return placed(card);
  const others = scene.cards.filter((c) => c.id !== added.id && !c.frame);
  const middle = {
    x: (a.x + a.w / 2 + b.x + b.w / 2) / 2 - card.w / 2,
    y: (a.y + a.h / 2 + b.y + b.h / 2) / 2 - card.h / 2,
  };
  const free = ASIDE.map((k) => ({ ...card, x: middle.x + k * (card.w + GAP_X), y: middle.y })).find(
    (tried) => !others.some((other) => near(tried, other)),
  );
  return placed(free ?? card);
}

/**
 * The frames about to lose their last card, on a Snap diagram (T493): each pinned where it is drawn, so that
 * emptied it stays there. While a frame holds cards it has no place of its own, the box round them (T488),
 * and the place it had before is long out of date. `going`, the cards the gesture takes out of their frame.
 */
export function pinEmptied(board: Board, going: readonly string[]): Placed[] {
  if (!board.byHand) return [];
  const out = new Set(going);
  const emptied = [...framesOf(board)].filter(
    ([frame, held]) => !out.has(frame.id) && held.every((e) => out.has(e.id)),
  );
  if (emptied.length === 0) return [];
  const drawn = layoutBoard(board).cards;
  return emptied.flatMap(([frame]): Placed[] => {
    const card = drawn.find((c) => c.id === frame.id);
    const at = card && whole(card);
    if (!at || (frame.at?.x === at.x && frame.at?.y === at.y)) return [];
    return [{ event: "ElementPlaced", board: board.id, id: frame.id, at }];
  });
}

/**
 * The board goes by hand: each card with no place of its own, but those `given`, takes the one the
 * links give it, on a board `span` wide when the page says how wide it shows it.
 */
function goingByHand(board: Board, given: ReadonlySet<string>, span?: number): BoardEvent[] {
  const drawn = layoutBoard(board, DEFAULT_LOCALE, span);
  const placed: Placed[] = drawn.cards
    .filter((c) => !given.has(c.id) && !board.elements.find((e) => e.id === c.id)?.at)
    .map((c) => ({ event: "ElementPlaced", board: board.id, id: c.id, at: whole(c), drawn: true }));
  // Every card in place before the switch: a moment of the history between the two would show a Snap half placed.
  return [...placed, { event: "BoardPlacing", board: board.id, byHand: true }];
}

const whole = (p: Point): Point => ({ x: Math.round(p.x), y: Math.round(p.y) });
