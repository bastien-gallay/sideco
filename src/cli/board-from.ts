/**
 * `sideco move ID… --to-new-board "Title"` (T366): a board of the same workshop, made for the cards, which go
 * there under their ids, as with `--to-board`. Sent as one gesture: one undo, on either board, takes it all back.
 * `sideco board new "Title" --from CONTEXT [--system ID]` (S8): the container diagram of a C4 context.
 */
import { boardFrom, movedToNew } from "../domain/board-from.ts";
import type { Command } from "../domain/commands.ts";
import { noBoard } from "../domain/guards.ts";
import { levelTwo } from "../domain/level-two.ts";
import { findBoard, type Workspace } from "../domain/workspace.ts";
import { addressOf, warnIfOld } from "./address.ts";
import { type Args, UsageError } from "./args.ts";
import { defaultBoard } from "./choose.ts";
import type { Posted, Server } from "./client.ts";

type Send = (commands: Command[]) => Promise<Posted>;

/** The verbs that make a board and fill it in one gesture: what they said, or undefined for any other verb. */
export async function makingBoard(
  verb: string,
  args: Args,
  read: () => Workspace,
  send: Send,
  server: Server,
): Promise<string | undefined> {
  if (verb === "board" && args.positional[0] === "new" && args.flags.has("from"))
    return containersOf(read(), args, send, server);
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

/** The container diagram of a context, and what it says: each card of level 1 with its copy (S8). */
async function containersOf(ws: Workspace, args: Args, send: Send, server: Server): Promise<string> {
  const [title, from] = [args.positional[1]?.trim(), args.flags.get("from") ?? ""];
  if (!title) throw new UsageError('usage: board new "Title" --from CONTEXT [--system ID] [--id ID]');
  const format = args.flags.get("format");
  if (format !== undefined && format !== "c4-container")
    throw new UsageError(`--from makes a c4-container board, not a ${format} one`);
  const context = findBoard(ws, from);
  if (!context) throw noBoard(ws, from);
  const address = (card: string) => addressOf(server.url, context, card, server.links);
  const made = levelTwo(ws, context, title, args.flags.get("system"), address, args.flags.get("id"));
  const copies = ((await send(made.commands)).minted[1] ?? "").split(" ");
  warnIfOld(server);
  const pairs = context.elements.map((e, i) => `${e.id} → ${copies[i] ?? "?"}`).join(", ");
  return `made ${made.board} (c4-container) from ${context.id}, ${made.system} the system detailed: ${pairs}`;
}
