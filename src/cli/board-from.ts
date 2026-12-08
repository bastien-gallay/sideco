/**
 * `sideco move ID… --to-new-board "Title"` (T366): a board of the same workshop, made for the cards, which go
 * there under their ids, as with `--to-board`. Sent as one gesture: one undo, on either board, takes it all back.
 */
import { boardFrom, movedToNew } from "../domain/board-from.ts";
import type { Command } from "../domain/commands.ts";
import { noBoard } from "../domain/guards.ts";
import { findBoard, type Workspace } from "../domain/workspace.ts";
import { type Args, UsageError } from "./args.ts";
import { defaultBoard } from "./choose.ts";

type Send = (commands: Command[]) => Promise<unknown>;

/** The verbs that make a board and fill it in one gesture: what they said, or undefined for any other verb. */
export async function makingBoard(
  verb: string,
  args: Args,
  read: () => Workspace,
  send: Send,
): Promise<string | undefined> {
  if (verb !== "move" || !args.flags.has("to-new-board")) return undefined;
  if (args.flags.has("lane") || args.flags.has("to-board"))
    throw new UsageError("--to-new-board takes neither --lane nor --to-board");
  const [board, title] = [defaultBoard(read(), args, true), args.flags.get("to-new-board")];
  return moveToNewBoard(read(), board, args.positional, title, send);
}

export async function moveToNewBoard(
  ws: Workspace,
  from: string | undefined,
  ids: readonly string[],
  title: string | undefined,
  send: Send,
): Promise<string> {
  if (ids.length === 0 || !title?.trim())
    throw new UsageError('usage: move ID... --to-new-board "Title" [--board B]');
  const board = from === undefined ? undefined : findBoard(ws, from);
  if (!board) throw noBoard(ws, from ?? "");
  const made = boardFrom(ws, board, ids, title.trim());
  await send(made.commands);
  return movedToNew(ids, made.board, board.format);
}
