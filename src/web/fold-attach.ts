/**
 * A kanban viewed folded (T457): a card put inside a block, a story and its tasks, becomes a task of the
 * story; a task taken out of its block is no longer one, as a file put in a folder or taken out (T480, N387).
 *
 * Inside a block is right above one of its tasks, or, for a free card, right under a story with no task yet
 * (T481, T483); for
 * a task of the block, its last place is inside too, so that it can be put there. A task carried to
 * another lane goes on with its story: only a block it is put in changes its story. The block's last task
 * at the foot of its lane, moved lower, goes out (T481). The move and what it changes are one gesture.
 */
import type { Command } from "../domain/commands.ts";
import { laneStack, type Stacked } from "../domain/layout/folded.ts";
import { holds, parentOf } from "../domain/parent.ts";
import { type Board, type Element, findElement } from "../domain/workspace.ts";

/** The commands a move asks for in a folded kanban: the move, and the card attached or detached. */
export function foldDrop(board: Board, command: Command): Command[] {
  if (board.view !== "folded" || command.kind !== "move" || command.lane === undefined) return [command];
  const el = findElement(board, command.id);
  // Carried to another lane with no place in it, as by Shift and → or a lane's button: it keeps its story.
  if (!el || (command.before === undefined && el.lane !== command.lane)) return [command];
  const stack = laneStack(board, command.lane, { without: el.id });
  const at = command.before === undefined ? stack.length : stack.findIndex((s) => s.e.id === command.before);
  if (at < 0) return [command];
  const parent = parentOf(board, el);
  // Its block, when it is shown in it and stays in its lane.
  const home = parent && parent.lane === el.lane && el.lane === command.lane ? parent : undefined;
  // Shown last already, sent to the foot of its lane: the only way lower is out of its block.
  const out = home && command.before === undefined && laneStack(board, command.lane).at(-1)?.e === el;
  const story = out ? undefined : blockAt(board, stack, at, el, home);
  if (story && story !== parent && holds(board, story, el))
    return [command, { kind: "attach", board: board.id, id: el.id, parent: story.id }];
  if (home && story !== home) return [command, { kind: "detach", board: board.id, id: el.id }];
  return [command];
}

/** The story whose block place `at` of the lane is inside, for `el` put there; `home`, its own block. */
function blockAt(
  board: Board,
  stack: Stacked[],
  at: number,
  el: Element,
  home?: Element,
): Element | undefined {
  const below = stack[at];
  if (below?.under) return parentOf(board, below.e);
  const above = stack[at - 1];
  if (!above) return undefined;
  // Right under a story with no task at all yet, on any lane: an empty block (T481), which only a free card
  // enters; a card that is a story's keeps it as it goes by (T483).
  const empty = !board.elements.some((e) => parentOf(board, e) === above.e);
  if (!above.under && empty && !parentOf(board, el) && holds(board, above.e, el)) return above.e;
  if (above.e === home) return home;
  if (!home) return undefined;
  return above.under && parentOf(board, above.e) === home ? home : undefined;
}

/**
 * Whether a move puts the card where it is shown already, at the foot of its lane: a card dragged and let go
 * there asks nothing, where Shift and ↓ on it takes it out of its block (T481).
 */
export function inPlace(board: Board, command: Command): boolean {
  if (board.view !== "folded" || command.kind !== "move" || command.before !== undefined) return false;
  const el = findElement(board, command.id);
  return (
    el?.lane === command.lane && command.lane !== undefined && laneStack(board, command.lane).at(-1)?.e === el
  );
}

/** Cards carried together, each with what its move changes: one gesture (T481). */
export const foldDrops = (board: Board, commands: Command[]): Command[] =>
  commands.flatMap((command) => foldDrop(board, command));

/**
 * Shift and ↓ on a task shown last in its lane, under its story: the move that takes it out at the
 * foot (T481), which foldDrop detaches; undefined for any other card.
 */
export function outAtFoot(board: Board, id: string): Command | undefined {
  const el = findElement(board, id);
  if (board.view !== "folded" || el?.lane === undefined) return undefined;
  const last = laneStack(board, el.lane).at(-1);
  return last?.e === el && last.under ? { kind: "move", board: board.id, id, lane: el.lane } : undefined;
}
