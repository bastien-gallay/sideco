/**
 * The actions of an agent's main path that the shell held alone (T463): a board made,
 * removed or retitled, its address, the page shown, and the agent's own last gesture taken
 * back or put back. Each answers what `sideco` prints, so an agent need not leave its tools,
 * and the sandbox that holds its shell, for a gesture it makes every day.
 */

import { addressIn } from "../domain/address.ts";
import { boardMade } from "../domain/board-from.ts";
import type { Command } from "../domain/commands.ts";
import { asElementId } from "../domain/ids.ts";
import { said } from "../domain/take-back.ts";
import { viewOf } from "../domain/viewing.ts";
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

/** A string argument as given, "" included: "" says the workshop's word, as on the shell. */
const given = (args: Args, key: string): string | undefined =>
  typeof args[key] === "string" ? (args[key] as string) : undefined;

/** A setting given, "" or clear: true for none; never taken away by omission, as origin and hint. */
function cleared(args: Args, key: string, what: string): string {
  const value = given(args, key);
  if (args.clear === true) {
    if (value) throw new Refused(`${key} and clear: one of them, not both`);
    return "";
  }
  if (value === undefined) throw new Refused(`${key} needs ${what}, or clear: true`);
  return value;
}

/**
 * What a call of `lane` asks, by what it gives: a name alone adds a lane (before one, if given); a lane and a
 * name renames it; a lane and before moves it, "" to the end; a lane and remove takes it away. Two at once,
 * none, or an empty name or lane, is refused: one gesture a call, never one guessed.
 */
function laneCommand(context: ToolContext, args: Args): Command {
  const board = boardOf(context.hub.workspace, text(args, "board")).id;
  const [lane, name, before] = ["lane", "name", "before"].map((key) => {
    const value = args[key];
    if (value !== undefined && typeof value !== "string") throw new Refused(`lane: ${key} is a string`);
    // "" names no lane, and no lane takes an empty name, as on the shell; before "" alone says the end.
    if (value === "" && key !== "before")
      throw new Refused(`lane: ${key} is never empty; leave it out instead`);
    return value;
  });
  const remove = args.remove === true;
  if (lane === undefined) {
    if (remove) throw new Refused("remove needs the lane it removes");
    if (name === undefined) throw new Refused("lane needs a name to add one, or the lane it acts on");
    if (before === "") throw new Refused("lane: leave before out to add a lane at the end");
    return { kind: "add-lane", board, label: name, ...(before ? { before } : {}) };
  }
  const asked = [name !== undefined, before !== undefined, remove].filter(Boolean).length;
  if (asked !== 1)
    throw new Refused('lane takes one of name (rename), before (move; "", to the end) or remove: true');
  if (remove) return { kind: "remove-lane", board, lane };
  if (name !== undefined) return { kind: "name-lane", board, lane, label: name };
  return { kind: "move-lane", board, lane, ...(before ? { before } : {}) };
}

/** sideco_boards' actions that write, say the address and show the page. */
export const BOARD_ACTIONS = {
  new: (context: ToolContext, args: Args): string => {
    const [given, format, origin, folder] = ["id", "format", "card", "folder"].map((key) => text(args, key));
    const made = boardMade(titleOf(args, "new"), { id: given, format, origin, folder });
    const id = "board" in made ? made.board : "";
    run(context, made);
    const board = chosen(context.hub.workspace, id);
    return context.page ? `${id} (${addressIn(context.page.origin, board, undefined, "go")})` : id;
  },
  rm: (context: ToolContext, args: Args): string => {
    // Several at once (S533): one removal, one undo bringing them all back, as on the home page.
    if (args.boards !== undefined) {
      if (text(args, "board") !== undefined) throw new Refused("rm takes board or boards, not both");
      const boards = Array.isArray(args.boards) ? [...new Set(args.boards)] : [];
      run(context, { kind: "remove-boards", boards });
      return `removed boards ${boards.join(", ")}`;
    }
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
    return run(context, {
      kind: "hint-lane",
      board: boardOf(context.hub.workspace, text(args, "board")).id,
      lane,
      hint: cleared(args, "hint", "the text that describes the lane"),
    });
  },
  // A kanban's tasks folded under their story, or its cards in their order (T589): `sideco view` on the shell.
  view: (context: ToolContext, args: Args): string => {
    const view = viewOf(text(args, "view"));
    if (!view) throw new Refused("view needs folded or plain");
    return run(context, {
      kind: "view",
      board: boardOf(context.hub.workspace, text(args, "board")).id,
      ...view,
    });
  },
  // A lane of a kanban or a retro, a story map's version (T664): `sideco lane` on the shell, one gesture a call.
  lane: (context: ToolContext, args: Args): string => run(context, laneCommand(context, args)),
  // A board's settings, as the shell has them (T663): its question, its folder, an axis of a sort, a key's colour.
  purpose: (context: ToolContext, args: Args): string =>
    run(context, {
      kind: "purpose",
      board: boardOf(context.hub.workspace, text(args, "board")).id,
      purpose: cleared(args, "purpose", "the question the board answers"),
    }),
  // With rename, the folder named takes another name, every board of it (T686).
  folder: (context: ToolContext, args: Args): string => {
    const to = given(args, "rename");
    if (to !== undefined && (text(args, "board") !== undefined || args.boards !== undefined))
      throw new Refused("folder with rename renames the folder, every board of it: give no board");
    // Several boards at once (S533): one filing, one undo taking it back, as on the home page.
    if (to === undefined && args.boards !== undefined) {
      if (text(args, "board") !== undefined) throw new Refused("folder takes board or boards, not both");
      return run(context, {
        kind: "file-boards",
        boards: args.boards,
        folder: cleared(args, "folder", "the folder the boards go in"),
      });
    }
    return run(
      context,
      to === undefined
        ? {
            kind: "folder",
            board: boardOf(context.hub.workspace, text(args, "board")).id,
            folder: cleared(args, "folder", "the folder the board goes in"),
          }
        : { kind: "rename-folder", folder: text(args, "folder"), to },
    );
  },
  axis: (context: ToolContext, args: Args): string => {
    const axis = text(args, "axis");
    if (axis !== "x" && axis !== "y") throw new Refused("axis needs the axis it names: x or y");
    return run(context, {
      kind: "name-axis",
      board: boardOf(context.hub.workspace, text(args, "board")).id,
      axis,
      label: cleared(args, "name", "the axis's name"),
      // An end given empty gives back the workshop's word for it, as on the shell.
      low: given(args, "low"),
      high: given(args, "high"),
    });
  },
  colour: (context: ToolContext, args: Args): string => {
    const key = text(args, "key");
    const colour = text(args, "colour");
    if (key === undefined || colour === undefined)
      throw new Refused("colour needs the key of a label (type, epic, @) and a colour, or auto");
    // `@` alone is the short way to say the key of every `@name`, as on the shell.
    return run(context, {
      kind: "colour-label",
      key: key === "@" ? "assignee" : key,
      ...(colour === "auto" ? {} : { colour }),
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
