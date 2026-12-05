/**
 * A kanban viewed folded (T457): a card put inside a block, a story and its tasks, becomes a task of the
 * story; a task taken out of its block is no longer one, as a file put in a folder or taken out (T480, N387).
 *
 * Inside a block is right above one of its tasks; for a task of the block, its last place is inside too,
 * so that it can be put there. A task carried to another lane goes on with its story: only a block it is
 * put in changes its story. The move and what it changes are sent as one gesture, one Undo.
 */
import type { Command } from "../domain/commands.ts";
import { laneStack, type Stacked } from "../domain/layout/folded.ts";
import { holds, parentOf } from "../domain/parent.ts";
import { type Board, type Element, findElement } from "../domain/workspace.ts";

/** The commands a move asks for in a folded kanban: the move, and the card attached or detached. */
export function foldDrop(board: Board, command: Command): Command[] {
  if (board.view !== "folded" || command.kind !== "move" || command.lane === undefined) return [command];
  const el = findElement(board, command.id);
  if (!el) return [command];
  const stack = laneStack(board, command.lane, { without: el.id });
  const at = command.before === undefined ? stack.length : stack.findIndex((s) => s.e.id === command.before);
  if (at < 0) return [command];
  const parent = parentOf(board, el);
  // Its block, when it is shown in it and stays in its lane.
  const home = parent && parent.lane === el.lane && el.lane === command.lane ? parent : undefined;
  const story = blockAt(board, stack, at, home);
  if (story && story !== parent && holds(board, story, el))
    return [command, { kind: "attach", board: board.id, id: el.id, parent: story.id }];
  if (home && story !== home) return [command, { kind: "detach", board: board.id, id: el.id }];
  return [command];
}

/** The story whose block place `at` of the lane is inside; `home`, the block of the card put there. */
function blockAt(board: Board, stack: Stacked[], at: number, home?: Element): Element | undefined {
  const below = stack[at];
  if (below?.under) return parentOf(board, below.e);
  const above = stack[at - 1];
  if (!home || !above) return undefined;
  return above.e === home || (above.under && parentOf(board, above.e) === home) ? home : undefined;
}
