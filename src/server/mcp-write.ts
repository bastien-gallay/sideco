/**
 * The MCP tools that write (ADR 0001, D4; T350): sideco_cards, sideco_links and
 * sideco_notes. Each action builds the command its CLI verb sends, from the same
 * table (verbs.ts, T391), checked by the same `parseCommand`, and answers what
 * `sideco` prints. sideco_batch runs the same actions in one all-or-nothing batch
 * (mcp-batch.ts).
 */

import { type Command, CommandError, parseCommand } from "../domain/commands.ts";
import { readPair } from "../domain/model.ts";
import { type Build, cardsOf, VERBS, type Verb } from "../domain/verbs.ts";
import type { Workspace } from "../domain/workspace.ts";
import { type Args, boardOf, run, text } from "./mcp-args.ts";
import type { Tool, ToolContext } from "./mcp-tools.ts";

/** One writing tool, as sideco_batch also runs it: its builds, the arguments that tell the board, its words for the wire's. */
export interface Writing {
  tool: Omit<Tool, "actions">;
  builds: Record<string, Build>;
  /** The arguments whose card or note tells the board, in that order. */
  heldBy: readonly string[];
  /** The wire's fields this tool names otherwise: a refusal speaks the tool's words. */
  words: Record<string, string>;
}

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
    // A note on a link names it by its pair, `T1>T2` (T333): its first card tells the board.
    const held = writing.heldBy.map((key) =>
      key === "cards" ? firstCard(args) : key === "card" ? cardHeld(text(args, key)) : text(args, key),
    );
    return parseCommand(build(args, boardOf(ws, text(args, "board") ?? board, held, otherwise).id));
  } catch (error) {
    throw inWords(error, writing);
  }
}

/** A card, or a link's pair whose first card tells the board (T333). */
const cardHeld = (card: string | undefined): string | undefined => readPair(card)?.src ?? card;

/** The first of the cards an action sends, which tells the board as one card does. */
const firstCard = (args: Args): string | undefined => {
  const [first] = (cardsOf(args) as unknown[] | undefined) ?? [];
  return typeof first === "string" ? first : undefined;
};

/** The builds of a tool: its verbs of the table. */
const verbs = (...names: readonly Verb[]): Record<string, Build> =>
  Object.fromEntries(names.map((name) => [name, VERBS[name]]));

export const CARDS: Writing = {
  tool: {
    name: "sideco_cards",
    description:
      "Write the cards of a Sideco board, as the sideco command line does. add: a card of a type, placed by col, lane or from a card (linked, with an edge label); answers its id. rename, detail, move (col, lane, before), rm, done, undone, label, unlabel: one card, by its id. attach: the card becomes a part of parent, a task of its story, distinct from a link; detach lets it go. gather: the cards say the same, one group of a retro's points, the oldest seen; ungather takes card out; top puts it on top of its pile, the one seen. retype: the card takes another kind, and the next id of its letter. undo, redo: your own last gesture on the board, named; never the user's, nor another session's; dry_run first says which. move-col: a column of a timeline, or a run of count columns from col, to start at to_col, with their cards (T416); insert-col: an empty column at col, the others one further; rm-col: column col, empty. place: a card at x, y on a Snap diagram, laid out by hand; placing: hand or auto, how the board is laid out. move with to_board: the cards go to another board under their ids; with to_new_board, a title, to a new board of the same workshop made for them, one undo taking it all back; copy: copies of them go there, the cards stay, and it answers each copy. The board is the card's, or the only one; name it otherwise.",
    inputSchema: {
      type: "object",
      properties: {
        board: { type: "string", description: "A board id; by default the card's board, or the only one." },
        card: { type: "string", description: "The card acted on, by its id (E1, C2…); not for add." },
        parent: {
          type: "string",
          description: "attach: the card it becomes a part of, a task's story (S1…).",
        },
        type: {
          type: "string",
          description: "add, retype: the card's type, as `sideco formats` lists them.",
        },
        new_id: {
          type: "string",
          description: "retype: the id it takes; the next of its letter by default.",
        },
        dry_run: {
          type: "boolean",
          description: "undo, redo: say what it would take back, and write nothing.",
        },
        title: { type: "string", description: "add, rename: the card's title, six words or fewer." },
        detail: {
          type: "string",
          description:
            "add, detail: the card's detail: rules, examples, sources. detail replaces it whole: read the card first with sideco_boards show and the card, a board giving each detail by its first line.",
        },
        col: {
          type: "integer",
          minimum: 1,
          description:
            "add, move: the column of a timeline; move-col: the first one moved; insert-col, rm-col: the column inserted, empty, or removed, empty.",
        },
        count: {
          type: "integer",
          minimum: 1,
          description: "move-col: how many columns move, from col; 1 by default.",
        },
        to_col: {
          type: "integer",
          minimum: 1,
          description: "move-col: the column the first one moved takes.",
        },
        x: {
          type: "integer",
          minimum: 0,
          maximum: 100000,
          description: "place: where the card stands across, on a Snap diagram.",
        },
        y: {
          type: "integer",
          minimum: 0,
          maximum: 100000,
          description: "place: where the card stands down, on a Snap diagram.",
        },
        placing: {
          type: "string",
          enum: ["hand", "auto"],
          description: "placing: hand, the board laid out by hand (Snap); auto, by its workshop.",
        },
        lane: { type: "string", description: "add, move, copy: the lane of a kanban, a retro or a plan." },
        to_board: { type: "string", description: "move, copy: the board the cards go to (T399)." },
        to_new_board: {
          type: "string",
          description: "move: the title of a new board, of the same workshop, the cards go to (T366).",
        },
        cards: {
          type: "array",
          items: { type: "string" },
          description:
            "move, copy to another board: several cards at once, instead of card; gather: the cards that say the same.",
        },
        before: {
          type: "string",
          description:
            "add, move: the card to stand before, in its cell; on a sequence, a message before a message, a participant before a participant.",
        },
        from: { type: "string", description: "add: the card the new one follows, linked from it." },
        between: {
          type: "array",
          items: { type: "string" },
          minItems: 2,
          maxItems: 2,
          description:
            "add, on a diagram: the link [start, end] the new card cuts through, linked on both sides; the link keeps its name to the new card. Not with from.",
        },
        edge: {
          type: "string",
          description: "add: the label of the link from `from`, or from the new card on with `between`.",
        },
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
  words: {
    label: "title",
    id: "card",
    edgeLabel: "edge",
    at: "col",
    byHand: "placing",
    "cards[0].id": "card",
  },
  builds: verbs(
    "add",
    "rename",
    "detail",
    "move",
    "copy",
    "rm",
    "done",
    "undone",
    "label",
    "unlabel",
    "move-col",
    "insert-col",
    "rm-col",
    "place",
    "placing",
    "attach",
    "detach",
    "retype",
    "gather",
    "ungather",
    "top",
  ),
};

export const LINKS: Writing = {
  tool: {
    name: "sideco_links",
    description:
      "Write the links between the cards of a Sideco board, as the sideco command line does. link: from src to dst, with a label; linking again renames it, but on a sequence; undirected true lays a plain relation with no arrow, false gives it back, absent keeps it. On a sequence, a link between two participants adds the message, the card of its label linked from one to the other, and answers its id: each link is a message of its own, a label and a direction required. unlink, reverse (its label kept). relink: move one end, the start to `from` or the arrow to `to`.",
    inputSchema: {
      type: "object",
      properties: {
        board: { type: "string", description: "A board id; by default the cards' board, or the only one." },
        src: { type: "string", description: "The card the link starts from (E1, C2…)." },
        dst: { type: "string", description: "The card the link points to." },
        label: { type: "string", description: "link: what the link says, such as yes or then." },
        undirected: {
          type: "boolean",
          description: "link: true for a link without a direction, false for an arrow.",
        },
        from: { type: "string", description: "relink: the card the link starts from instead." },
        to: { type: "string", description: "relink: the card the link points to instead." },
        alias: {
          type: "string",
          description: "sideco_batch, link on a sequence: the message's name as @name.",
        },
      },
      required: ["action"],
    },
  },
  heldBy: ["src", "dst"],
  words: {},
  builds: verbs("link", "unlink", "reverse", "relink"),
};

export const NOTES: Writing = {
  tool: {
    name: "sideco_notes",
    description:
      "Discuss on a Sideco board, as the sideco command line does. note: open a thread, on the board, on one card, or on a link (card T1>T2); answers its id. reply: answer a thread in it, never by a new note. resolve: close a whole thread once settled, or with all every open thread of the board. unresolve: open it again.",
    inputSchema: {
      type: "object",
      properties: {
        board: {
          type: "string",
          description: "A board id; by default the card's or the note's board, or the only one.",
        },
        text: { type: "string", description: "note, reply: what you write." },
        card: {
          type: "string",
          description:
            "note: the card the thread is about, or a link by its pair as T1>T2; none for the board.",
        },
        note: { type: "string", description: "reply, resolve, unresolve: the thread, by its note id (N1…)." },
        alias: { type: "string", description: "sideco_batch, note: a name later actions use as @name." },
        all: { type: "boolean", description: "resolve: every open thread of the board, in place of note." },
      },
      required: ["action"],
    },
  },
  heldBy: ["card", "note"],
  words: { target: "card", to: "note", id: "note" },
  builds: verbs("note", "reply", "resolve", "unresolve"),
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
