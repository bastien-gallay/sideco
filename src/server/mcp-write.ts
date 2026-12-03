/**
 * The MCP tools that write (ADR 0001, D4; T350): sideco_cards, sideco_links and
 * sideco_notes. Each action builds the command its CLI verb sends, checked by the
 * same `parseCommand`, and answers what `sideco` prints. sideco_batch runs the same
 * actions in one all-or-nothing batch (mcp-batch.ts).
 */
import { type Command, CommandError, parseCommand } from "../domain/commands.ts";
import type { Workspace } from "../domain/workspace.ts";
import { type Args, boardOf, run, text } from "./mcp-args.ts";
import type { Tool, ToolContext } from "./mcp-tools.ts";
import { Refused } from "./refused.ts";

/** The raw command an action stands for, on the board it acts on. */
export type Build = (args: Args, board: string) => Record<string, unknown>;

/** One writing tool, as sideco_batch also runs it: its builds, the arguments that tell the board, its words for the wire's. */
export interface Writing {
  tool: Omit<Tool, "actions">;
  builds: Record<string, Build>;
  /** The arguments whose card or note tells the board, in that order. */
  heldBy: readonly string[];
  /** The wire's fields this tool names otherwise: a refusal speaks the tool's words. */
  words: Record<string, string>;
}

const integer = (args: Args, key: string): number | undefined =>
  typeof args[key] === "number" ? args[key] : undefined;
const strings = (args: Args, key: string): unknown => (Array.isArray(args[key]) ? args[key] : undefined);

/** A refusal in the tool's own words: the wire's `label` is the card's `title` to sideco_cards. */
function inWords(error: unknown, writing: Writing): unknown {
  const said = error instanceof CommandError && error.field ? writing.words[error.field] : undefined;
  if (!said || !(error instanceof CommandError)) return error;
  return new CommandError(error.message.replace(`\`${error.field}\``, `\`${said}\``), said);
}

/**
 * The command an action builds, checked, or refused in the tool's words; on the board
 * the action names, else `board` (a batch's), else its card's or note's, else `otherwise`
 * (in a batch, the board of the action before: an @name is on no board yet), else the only one.
 */
export function commandFor(
  ws: Workspace,
  writing: Writing,
  build: Build,
  args: Args,
  board?: string,
  otherwise?: string,
): Command {
  try {
    const held = writing.heldBy.map((key) => (key === "cards" ? firstOf(args, key) : text(args, key)));
    return parseCommand(build(args, boardOf(ws, text(args, "board") ?? board, held, otherwise).id));
  } catch (error) {
    throw inWords(error, writing);
  }
}

const card = (args: Args) => text(args, "card");

/** The first card of a list, which tells the board as one card does. */
const firstOf = (args: Args, key: string): string | undefined => {
  const list = args[key];
  return Array.isArray(list) && typeof list[0] === "string" ? list[0] : undefined;
};

/** The cards sent to another board: the list, else the one card (T399). */
const cardsOf = (args: Args): unknown => {
  const one = card(args);
  return strings(args, "cards") ?? (one === undefined ? undefined : [one]);
};

/** To another board, as `sideco move|copy ID… --to-board B [--lane L]` (T399); `copy` needs one. */
function toBoard(
  kind: "transfer" | "copy",
  verb: string,
  args: Args,
  board: string,
): Record<string, unknown> {
  const to = text(args, "to_board");
  if (to === undefined) throw new Refused(`${verb} to another board needs to_board`);
  return { kind, board, ids: cardsOf(args), to, lane: text(args, "lane") };
}

export const CARDS: Writing = {
  tool: {
    name: "sideco_cards",
    description:
      "Write the cards of a Sideco board, as the sideco command line does. add: a card of a type, placed by col, lane or from a card (linked, with an edge label); answers its id. rename, detail, move (col, lane, before), rm, done, undone, label, unlabel: one card, by its id. move with to_board: the cards go to another board under their ids; copy: copies of them go there, the cards stay, and it answers each copy. The board is the card's, or the only one; name it otherwise.",
    inputSchema: {
      type: "object",
      properties: {
        board: { type: "string", description: "A board id; by default the card's board, or the only one." },
        card: { type: "string", description: "The card acted on, by its id (E1, C2…); not for add." },
        type: { type: "string", description: "add: the card's type, as `sideco formats` lists them." },
        title: { type: "string", description: "add, rename: the card's title, six words or fewer." },
        detail: { type: "string", description: "add, detail: the card's detail: rules, examples, sources." },
        col: { type: "integer", minimum: 1, description: "add, move: the column of a timeline." },
        lane: { type: "string", description: "add, move, copy: the lane of a kanban, a retro or a plan." },
        to_board: { type: "string", description: "move, copy: the board the cards go to (T399)." },
        cards: {
          type: "array",
          items: { type: "string" },
          description: "move, copy to another board: several cards at once, instead of card.",
        },
        before: { type: "string", description: "add, move: the card to stand before, in its cell." },
        from: { type: "string", description: "add: the card the new one follows, linked from it." },
        edge: { type: "string", description: "add: the label of the link from `from`." },
        labels: {
          type: "array",
          items: { type: "string" },
          description: "label, unlabel: labels, such as type:bug.",
        },
        alias: { type: "string", description: "sideco_batch, add: a name later actions use as @name." },
      },
      required: ["action"],
    },
  },
  heldBy: ["card", "cards", "from", "before"],
  words: { label: "title", id: "card", edgeLabel: "edge" },
  builds: {
    add: (args, board) => ({
      kind: "add",
      board,
      type: text(args, "type"),
      label: text(args, "title"),
      col: integer(args, "col"),
      lane: text(args, "lane"),
      detail: text(args, "detail"),
      before: text(args, "before"),
      from: text(args, "from"),
      edgeLabel: text(args, "edge"),
      alias: text(args, "alias"),
    }),
    rename: (args, board) => ({ kind: "rename", board, id: card(args), label: text(args, "title") }),
    // An empty detail clears it, as `sideco detail E1 ""` does.
    detail: (args, board) => ({ kind: "annotate", board, id: card(args), detail: args.detail }),
    move: (args, board) =>
      args.to_board === undefined
        ? {
            kind: "move",
            board,
            id: card(args),
            col: integer(args, "col"),
            lane: text(args, "lane"),
            before: text(args, "before"),
          }
        : toBoard("transfer", "move", args, board),
    copy: (args, board) => toBoard("copy", "copy", args, board),
    rm: (args, board) => ({ kind: "remove", board, id: card(args) }),
    done: (args, board) => ({ kind: "mark", board, id: card(args), done: true }),
    undone: (args, board) => ({ kind: "mark", board, id: card(args), done: false }),
    label: (args, board) => ({ kind: "label", board, id: card(args), labels: strings(args, "labels") }),
    unlabel: (args, board) => ({ kind: "unlabel", board, id: card(args), labels: strings(args, "labels") }),
  },
};

const ends = (args: Args) => ({ src: text(args, "src"), dst: text(args, "dst") });

/** relink moves one end of the link: its start to `from`, or its arrow to `to`. */
function relink(args: Args, board: string): Record<string, unknown> {
  const from = text(args, "from");
  const to = text(args, "to");
  if ((from === undefined) === (to === undefined))
    throw new Refused("relink moves one end: give from (the new start) or to (the new arrow), not both");
  return { kind: "relink", board, ...ends(args), end: from ? "src" : "dst", to: from ?? to };
}

export const LINKS: Writing = {
  tool: {
    name: "sideco_links",
    description:
      "Write the links between the cards of a Sideco board, as the sideco command line does. link: from src to dst, with a label; linking again renames it. unlink, reverse (its label kept). relink: move one end, the start to `from` or the arrow to `to`.",
    inputSchema: {
      type: "object",
      properties: {
        board: { type: "string", description: "A board id; by default the cards' board, or the only one." },
        src: { type: "string", description: "The card the link starts from (E1, C2…)." },
        dst: { type: "string", description: "The card the link points to." },
        label: { type: "string", description: "link: what the link says, such as yes or then." },
        from: { type: "string", description: "relink: the card the link starts from instead." },
        to: { type: "string", description: "relink: the card the link points to instead." },
      },
      required: ["action"],
    },
  },
  heldBy: ["src", "dst"],
  words: {},
  builds: {
    link: (args, board) => ({ kind: "link", board, ...ends(args), label: text(args, "label") }),
    unlink: (args, board) => ({ kind: "unlink", board, ...ends(args) }),
    reverse: (args, board) => ({ kind: "reverse", board, ...ends(args) }),
    relink,
  },
};

export const NOTES: Writing = {
  tool: {
    name: "sideco_notes",
    description:
      "Discuss on a Sideco board, as the sideco command line does. note: open a thread, on the board or on one card; answers its id. reply: answer a thread in it, never by a new note. resolve: close a whole thread once settled.",
    inputSchema: {
      type: "object",
      properties: {
        board: {
          type: "string",
          description: "A board id; by default the card's or the note's board, or the only one.",
        },
        text: { type: "string", description: "note, reply: what you write." },
        card: { type: "string", description: "note: the card the thread is about; none for the board." },
        note: { type: "string", description: "reply, resolve: the thread, by its note id (N1…)." },
        alias: { type: "string", description: "sideco_batch, note: a name later actions use as @name." },
      },
      required: ["action"],
    },
  },
  heldBy: ["card", "note"],
  words: { target: "card", to: "note", id: "note" },
  builds: {
    note: (args, board) => ({
      kind: "note",
      board,
      text: text(args, "text"),
      target: card(args),
      alias: text(args, "alias"),
    }),
    reply: (args, board) => ({ kind: "reply", board, to: text(args, "note"), text: text(args, "text") }),
    resolve: (args, board) => ({ kind: "resolve", board, id: text(args, "note") }),
  },
};

/** A writing tool as the client calls it: each action runs one command, as `sideco` does. */
export function tool(writing: Writing): Tool {
  const actions = Object.fromEntries(
    Object.entries(writing.builds).map(([action, build]) => [
      action,
      (context: ToolContext, args: Args) =>
        run(context, commandFor(context.hub.workspace, writing, build, args)),
    ]),
  );
  return { ...writing.tool, actions };
}
