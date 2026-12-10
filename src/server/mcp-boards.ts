/**
 * The actions of an agent's main path that the shell held alone (T463): a board made,
 * removed or retitled, its address, the page shown, and the agent's own last gesture taken
 * back or put back. Each answers what `sideco` prints, so an agent need not leave its tools,
 * and the sandbox that holds its shell, for a gesture it makes every day.
 */
import { addressIn } from "../domain/address.ts";
import { boardMade } from "../domain/commands.ts";
import { asElementId } from "../domain/ids.ts";
import { said } from "../domain/take-back.ts";
import { type Args, boardOf, chosen, run, text } from "./mcp-args.ts";
import type { ToolContext } from "./mcp-tools.ts";
import { Refused } from "./refused.ts";

/** Where the page is, and how to show it to the human; absent where the tools run without a companion. */
export interface PageAt {
  /** The page's address for this workspace: the companion's origin, then `/w/<id>`. */
  origin: string;
  show?: (address: string) => Promise<boolean>;
}

function pageOf({ page }: ToolContext): PageAt {
  if (!page) throw new Refused("no page here: run `sideco url` or `sideco open` from the shell");
  return page;
}

const titleOf = (args: Args, action: string): string => {
  const title = text(args, "title");
  if (title === undefined) throw new Refused(`${action} needs a title`);
  return title;
};

/** sideco_boards' actions that write, say the address and show the page. */
export const BOARD_ACTIONS = {
  new: (context: ToolContext, args: Args): string => {
    const made = boardMade(titleOf(args, "new"), text(args, "id"), text(args, "format"), text(args, "card"));
    const id = "board" in made ? made.board : "";
    run(context, made);
    const board = chosen(context.hub.workspace, id);
    return context.page ? `${id} (${addressIn(context.page.origin, board, undefined, "go")})` : id;
  },
  rm: (context: ToolContext, args: Args): string => {
    const board = text(args, "board");
    if (board === undefined) throw new Refused("rm needs the board to remove, by its id (see list)");
    run(context, { kind: "remove-board", board });
    return `removed board ${board}`;
  },
  // The card the board details (S13); clear, the board lets its card go. Neither is refused: never cleared by omission.
  origin: (context: ToolContext, args: Args): string => {
    const card = args.clear === true ? "" : text(args, "card");
    if (card === undefined) throw new Refused("origin needs the card the board details, or clear: true");
    return run(context, {
      kind: "origin",
      board: boardOf(context.hub.workspace, text(args, "board")).id,
      card,
    });
  },
  // A lane described (T637): a story map's version, as the column of a kanban; `sideco lane hint` on the shell.
  hint: (context: ToolContext, args: Args): string => {
    const lane = text(args, "lane");
    if (lane === undefined) throw new Refused("hint needs the lane it describes, by its id (see show)");
    // Never cleared by omission, as origin: an empty hint, or clear, takes it away.
    const hint = args.clear === true ? "" : text(args, "hint");
    if (hint === undefined) throw new Refused("hint needs the text that describes the lane, or clear: true");
    return run(context, {
      kind: "hint-lane",
      board: boardOf(context.hub.workspace, text(args, "board")).id,
      lane,
      hint,
    });
  },
  // A kanban's tasks folded under their story, or its cards in their order (T589): `sideco view` on the shell.
  view: (context: ToolContext, args: Args): string => {
    const view = text(args, "view");
    if (view !== "folded" && view !== "plain") throw new Refused("view needs folded or plain");
    return run(context, {
      kind: "view",
      board: boardOf(context.hub.workspace, text(args, "board")).id,
      ...(view === "folded" ? { view } : {}),
    });
  },
  retitle: (context: ToolContext, args: Args): string =>
    run(context, {
      kind: "retitle",
      board: boardOf(context.hub.workspace, text(args, "board")).id,
      title: titleOf(args, "retitle"),
    }),
  url: (context: ToolContext, args: Args): string => {
    const { origin } = pageOf(context);
    const card = text(args, "card");
    const named = text(args, "board");
    if (card === undefined && named === undefined) return origin;
    const board = boardOf(
      context.hub.workspace,
      named,
      card === undefined ? [] : [asElementId(card) ?? card],
    );
    const address = addressIn(origin, board, card, "go");
    if (address === undefined) throw new Refused(`no ${card} on ${board.id}`);
    return address;
  },
  // Safe to repeat, as `sideco open`: a page already open is left alone.
  open: async (context: ToolContext): Promise<string> => {
    const { origin, show } = pageOf(context);
    if (context.hub.watching > 0) return "already open in the browser";
    if (show && (await show(origin))) return "opened in the browser";
    throw new Refused(`could not open the browser from the companion: give the user the address, ${origin}`);
  },
};

/** sideco_cards' undo and redo: the agent's own last gesture on a board, named; with dry_run, nothing is written. */
const takeBack =
  (kind: "undo" | "redo") =>
  (context: ToolContext, args: Args): string => {
    const { hub, session } = context;
    const command = { kind, board: boardOf(hub.workspace, text(args, "board")).id };
    // The session's own gestures, not another's on the same project (T610).
    const who = { actor: "agent", session } as const;
    if (args.dry_run === true) return said(hub.workspace, command, who, true);
    const line = said(hub.workspace, command, who, false);
    hub.dispatch([command], who);
    return line;
  };

export const TAKE_BACK = { undo: takeBack("undo"), redo: takeBack("redo") };
