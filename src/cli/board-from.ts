/**
 * `sideco move ID… --to-new-board "Title"` (T366): a board of the same workshop, made for the cards, which go
 * there under their ids, as with `--to-board`. Sent as one gesture: one undo, on either board, takes it all back.
 */
import { boardFrom } from "../domain/board-from.ts";
import type { Command } from "../domain/commands.ts";
import { noBoard } from "../domain/guards.ts";
import { findBoard, type Workspace } from "../domain/workspace.ts";
import { UsageError } from "./args.ts";

export async function moveToNewBoard(
  ws: Workspace,
  from: string | undefined,
  ids: readonly string[],
  title: string | undefined,
  send: (commands: Command[]) => Promise<unknown>,
): Promise<string> {
  if (ids.length === 0 || !title?.trim())
    throw new UsageError('usage: move ID... --to-new-board "Title" [--board B]');
  const board = from === undefined ? undefined : findBoard(ws, from);
  if (!board) throw noBoard(ws, from ?? "");
  const made = boardFrom(ws, board, ids, title.trim());
  await send(made.commands);
  return `moved ${ids.join(", ")} to the new board ${made.board} (${board.format})`;
}
