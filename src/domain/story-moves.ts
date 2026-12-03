/**
 * A story carried from one lane of a story map to another (T363): let go in
 * another band, or moved by Shift and ↑ or ↓ past the edge of its own. Within
 * its band it moves among the stories of that lane alone. Each is a `move`, its
 * column kept, with the lane when it changes.
 */
import type { Command } from "./commands.ts";
import { laneCellOf, laneKind, laneOfStory, storyLanes } from "./story-lanes.ts";
import type { Board, Element } from "./workspace.ts";

/** Whether the card is in a row drawn in lanes: a story of a story map of two lanes or more. */
export function inStoryLanes(board: Board, el: Pick<Element, "type">): boolean {
  return laneKind(board) === el.type && storyLanes(board).length > 0;
}

type Move = Extract<Command, { kind: "move" }>;

const moving = (board: Board, el: Element, rest: Partial<Move>): Move => ({
  kind: "move",
  board: board.id,
  id: el.id,
  col: el.col,
  ...rest,
});

/** Shift and ↑ or ↓ on a story: within its band, or past its edge into the next lane, at the end that faces it. */
export function storyKeyMove(board: Board, el: Element, direction: "up" | "down"): Command | undefined {
  const lanes = storyLanes(board);
  const here = laneOfStory(board, el);
  const cell = laneCellOf(board, el, here);
  const at = cell.indexOf(el);
  if (direction === "up") {
    const before = cell[at - 1];
    if (before) return moving(board, el, { before: before.id });
    const above = lanes[lanes.indexOf(here ?? "") - 1];
    return above ? moving(board, el, { lane: above }) : undefined;
  }
  if (at < cell.length - 1) {
    const after = cell[at + 2];
    return moving(board, el, after ? { before: after.id } : {});
  }
  const below = lanes[lanes.indexOf(here ?? "") + 1];
  if (!below) return undefined;
  const first = laneCellOf(board, el, below)[0];
  return moving(board, el, { lane: below, ...(first ? { before: first.id } : {}) });
}

/**
 * A card let go in a cell of a timeline: into its step, before `target.before`, and, in the
 * stories' row drawn in lanes, into the lane of the band let go on. Undefined where it already is.
 */
export function cellDrop(
  board: Board,
  el: Element,
  target: { col: number; lane?: string; before?: string },
): Command | undefined {
  const here = laneOfStory(board, el);
  const cell = laneCellOf(board, el, here);
  const next = cell[cell.indexOf(el) + 1]?.id;
  const moved = target.lane !== undefined && target.lane !== here;
  if (!moved && target.col === el.col && target.before === next) return undefined;
  return moving(board, el, {
    col: target.col,
    ...(moved ? { lane: target.lane } : {}),
    ...(target.before ? { before: target.before } : {}),
  });
}
