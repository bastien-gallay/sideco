/**
 * sideco_cards' move with to_new_board (T366, D20): a board of the same workshop made for the cards, which go there
 * under their ids, as `sideco move ID… --to-new-board "Title"` does; one gesture, so one undo takes it all back.
 */
import { boardFrom, movedToNew } from "../domain/board-from.ts";
import { CommandError } from "../domain/commands.ts";
import { cardsOf } from "../domain/verbs.ts";
import { type Args, boardOf, text } from "./mcp-args.ts";
import type { ToolContext } from "./mcp-tools.ts";

type Action = (context: ToolContext, args: Args) => string | Promise<string>;

/** `move` as it was, unless it is to a new board. */
export const orNewBoard =
  (move: Action): Action =>
  (context, args) => {
    const title = text(args, "to_new_board");
    if (title === undefined) return move(context, args);
    if (text(args, "lane") !== undefined || text(args, "to_board") !== undefined)
      throw new CommandError("to_new_board takes neither lane nor to_board");
    const ids = (cardsOf(args) as string[] | undefined) ?? [];
    if (ids.length === 0 || !title.trim())
      throw new CommandError("move to a new board needs card or cards, and its title");
    const { hub, session } = context;
    const from = boardOf(hub.workspace, text(args, "board"), [ids[0]]);
    const made = boardFrom(hub.workspace, from, ids, title.trim());
    hub.dispatch(made.commands, { actor: "agent", session, together: true });
    return movedToNew(ids, made.board, from.format);
  };
