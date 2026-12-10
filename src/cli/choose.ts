/**
 * Which board, and which card of it, a command means: the one it names, else
 * `--board`, else `SIDECO_BOARD`, else the only board there is. A board or a
 * card that is not there is refused in words that list what is.
 */

import { boardChoice, holderOf, noteHolderOf } from "../domain/choose-board.ts";
import { asElementId, type ElementId } from "../domain/ids.ts";
import type { Board, Workspace } from "../domain/workspace.ts";
import { type Args, UsageError } from "./argv.ts";
import { readSetting } from "./setting.ts";

const setting = (name: string): string | undefined => readSetting(name, process.env);

export function defaultBoard(ws: Workspace, args: Args, required: boolean): string | undefined {
  const chosen = args.flags.get("board") ?? setting("SIDECO_BOARD");
  if (chosen) return chosen;
  if (ws.boards.length === 1) return ws.boards[0]?.id;
  if (!required) return undefined;
  throw new UsageError(
    ws.boards.length === 0
      ? 'no board yet; create one with `sideco board new "Title"`'
      : `which board? pass --board ID (boards: ${ws.boards.map((b) => b.id).join(", ")})`,
  );
}

/**
 * `show E1` and `url E1` name a card of the board; `show backlog` and `url backlog` a board.
 * A card that only one board holds needs no `--board`.
 */
export function named(ws: Workspace, args: Args): { board: Board; card?: ElementId } {
  const card = asElementId(args.positional[0] ?? "");
  if (!card) return { board: chooseBoard(ws, args.positional[0] ?? args.flags.get("board")) };
  return {
    board: chooseBoard(
      ws,
      args.flags.get("board") ?? setting("SIDECO_BOARD") ?? holderOf(ws, card) ?? noteHolderOf(ws, card),
    ),
    card,
  };
}

export function chooseBoard(ws: Workspace, id: string | undefined): Board {
  const board = boardChoice(ws, id ?? setting("SIDECO_BOARD"));
  if (typeof board === "string") throw new UsageError(board);
  return board;
}

/** The verbs sent as a board's are, that are of no board, or name theirs themselves. */
const BOARDLESS: ReadonlySet<string> = new Set(["board", "session", "colour"]);

/** A line on no board, which takes no default board: a folder renamed is every board of it (T686). */
export const onNoBoard = (verb: string, rest: readonly string[]): boolean =>
  BOARDLESS.has(verb) || (verb === "folder" && rest.includes("--rename"));
