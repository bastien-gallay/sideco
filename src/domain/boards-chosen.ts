/**
 * Boards chosen on the home page and acted on at once (S533, D89b): each command writes one gesture a board,
 * marked as one (T692), so that one undo on any of them takes it all back.
 */
import type { Command } from "./commands.ts";
import type { BoardEvent } from "./events.ts";
import { noBoard } from "./guards.ts";
import { spanning } from "./undo-across.ts";
import { type Board, findBoard, type Workspace } from "./workspace.ts";

type RemoveBoards = Extract<Command, { kind: "remove-boards" }>;

/** The boards named, each on the page: one unknown, or removed already, refuses them all by its name. */
export const liveBoards = (ws: Workspace, ids: readonly string[]): Board[] =>
  ids.map((id) => {
    const board = findBoard(ws, id);
    if (!board) throw noBoard(ws, id);
    return board;
  });

/** Boards chosen removed at once (T710): one undo brings them all back, their cards with them. */
export function removeBoards(ws: Workspace, cmd: RemoveBoards): BoardEvent[] {
  return spanning(
    ws,
    liveBoards(ws, cmd.boards).map(
      (board): BoardEvent => ({ event: "BoardRemoved", board: board.id, title: board.title }),
    ),
  );
}
