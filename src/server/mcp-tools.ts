/**
 * The MCP tools (ADR 0001, D4): one per object, each with an `action`. Their answers
 * are the text the command line prints, made by the same code (D5); a tool the agent
 * misuses answers in words that say what it takes. The reading ones are here;
 * sideco_turn's other actions are in mcp-turn.ts; the writing ones in mcp-write.ts
 * and mcp-batch.ts (T350).
 */

import { CommandError } from "../domain/commands.ts";
import { checkShow, describeBoard, describeBoards, describeCard, type ReadMore } from "../domain/describe.ts";
import { filesAt } from "../domain/files-at.ts";
import { asElementId } from "../domain/ids.ts";
import { describeFind } from "../domain/project-digest.ts";
import { LABEL_COLOUR_NAMES } from "../domain/render/labels.ts";
import type { Hub } from "./hub.ts";
import { type Args, boardOf, chosen, text } from "./mcp-args.ts";
import { BATCH } from "./mcp-batch.ts";
import { orNewBoard } from "./mcp-board-from.ts";
import { BOARD_ACTIONS, type PageAt, TAKE_BACK } from "./mcp-boards.ts";
import { TURN_ACTIONS, TURN_PROPERTIES } from "./mcp-turn.ts";
import { CARDS, LINKS, NOTES, tool } from "./mcp-write.ts";
import { Refused } from "./refused.ts";

export type { PageAt };

/** What a tool runs with: the companion's hub, the session the call is for (D6), and its page (T463). */
export interface ToolContext {
  hub: Hub;
  session: string;
  page?: PageAt;
}

export interface Tool {
  name: string;
  description: string;
  inputSchema: { type: "object"; properties: Record<string, unknown>; required: string[] };
  /** Each action's text; one that waits, as sideco_turn's wait will (T351), gives it later. */
  actions: Record<string, (context: ToolContext, args: Args) => string | Promise<string>>;
}

const NO_CHANGE = "no change from the human since you last asked";

const BOARDS: Tool = {
  name: "sideco_boards",
  description:
    "The Sideco boards the user and you edit together. list: every board, one line each. show: one board, each card with the first line of its details (details: all of them), or a part of it (lane, col, notes), or one card with its details, links and open threads (resolved: the closed ones too); reading a board follows it, so you are told the user's changes there. find: the cards that hold every word, on all boards or one. new: a board, with a title, a format, an id, the card it details if any, and a folder; rm removes one, its history kept; retitle: its id stays. lane: adds a lane (name, before), renames one (lane, name), moves one (lane, before) or removes an empty one (lane, remove), a story map's version as a kanban's column. hint: describes a lane, a story map's version (its goal, its measure) or a kanban's column, as show then says. view: a kanban folded, each story with its tasks under it, or plain. origin: the card the board details, one card one board; no card lets it go. purpose: the question the board answers; folder: the folder it goes in, or with rename a folder renamed, every board of it; axis: the name of an axis of a sort, x or y, and its ends; colour: the colour of every label of a key, on every board. url: the address of a board or a card, to cite it as a link; none, the page's. open: shows the page to the user, once, before your first write; a page already open is left alone.",
  inputSchema: {
    type: "object",
    properties: {
      board: { type: "string", description: "A board id, as list gives it." },
      boards: {
        type: "array",
        items: { type: "string" },
        description:
          "folder, rm: several boards at once, instead of board, one change that one undo takes back (S533).",
      },
      card: {
        type: "string",
        description:
          "show, url: one card, by its id (E1, C2…). new, origin: the card the board details (S13).",
      },
      title: { type: "string", description: "new, retitle: the board's title." },
      format: {
        type: "string",
        description: "new: its workshop, as `sideco formats` lists them; event-storming by default.",
      },
      id: { type: "string", description: "new: the board's id; by default made from its title." },
      lane: {
        type: "string",
        description:
          "show: one lane of a kanban, a retro or a story map. hint: the lane it describes. lane: the lane renamed, moved or removed.",
      },
      name: {
        type: "string",
        description:
          "lane: the name of a lane added or renamed, never empty. axis: its name; empty gives back the workshop's.",
      },
      before: {
        type: "string",
        description:
          "lane: the lane it goes before, added or moved; to add at the end, leave it out; to move to the end, empty. The end of a story map is above To sort.",
      },
      remove: { type: "boolean", description: "lane: the lane goes; an empty one only." },
      hint: {
        type: "string",
        description:
          "hint: what a lane is for, a story map's version as a kanban's column; empty takes it away.",
      },
      view: {
        type: "string",
        enum: ["folded", "plain"],
        description: "view: folded, each story with its tasks under it; plain, the cards in their order.",
      },
      col: { type: "integer", minimum: 1, description: "show: one column of a timeline." },
      details: {
        type: "boolean",
        description: "show: the cards with their details whole, not their first line only.",
      },
      resolved: {
        type: "boolean",
        description: "show, of one card: its resolved threads whole, not by their ids.",
      },
      brief: {
        type: "boolean",
        description: "show: the cards without even the first line of their details.",
      },
      notes: { type: "boolean", description: "show: the open notes and nothing else." },
      words: { type: "string", description: "find: the words every card found holds." },
      purpose: {
        type: "string",
        description: "purpose: the question the board answers; empty, the workshop's comes back.",
      },
      folder: {
        type: "string",
        description:
          "folder: the folder the board goes in, as the page groups them; empty takes it out. With rename: the folder to rename. new: the folder it is made in; none, it takes the folder of the card's board.",
      },
      rename: {
        type: "string",
        description:
          "folder: the new name of the folder named, every board of it at once, one undo taking it back; empty, its boards are in none.",
      },
      axis: { type: "string", enum: ["x", "y"], description: "axis: the axis it names." },
      low: { type: "string", description: "axis: the name of its low end; empty gives back the workshop's." },
      high: {
        type: "string",
        description: "axis: the name of its high end; empty gives back the workshop's.",
      },
      key: { type: "string", description: "colour: the key of a label, type, epic or @ for every @name." },
      colour: {
        type: "string",
        enum: [...LABEL_COLOUR_NAMES, "auto"],
        description: "colour: the colour of the key's labels, or auto to leave it to chance.",
      },
      clear: {
        type: "boolean",
        description:
          "origin: the board lets its card go. hint: the lane's description goes. purpose: the workshop's question comes back. folder: the board leaves its folder. axis: its name, the workshop's again.",
      },
    },
    required: ["action"],
  },
  actions: {
    list: ({ hub }) => describeBoards(hub.workspace),
    show,
    find: ({ hub }, args) => {
      const words = text(args, "words");
      if (!words) throw new Refused("find needs words to look for");
      const only = text(args, "board");
      return describeFind(
        hub.workspace,
        words,
        only === undefined ? undefined : chosen(hub.workspace, only).id,
      );
    },
    ...BOARD_ACTIONS,
  },
};

const TURN: Tool = {
  name: "sideco_turn",
  description:
    "The turn between the user and you on the Sideco boards. changes: what the user changed on the boards you follow since you last asked, once each. focus: point at cards, with why; none clears it. pass: hand the turn to the user with one question. wait: listen for the user's send, 150 s at most, then their changes; nothing yet, call it again. Every other tool's answer also ends with the user's changes.",
  inputSchema: {
    type: "object",
    properties: TURN_PROPERTIES,
    required: ["action"],
  },
  actions: {
    changes: ({ hub, session }) => {
      // Where the human writes is said when the agent asks, never as news (T449).
      const { text, writing } = hub.changesFor(session, true);
      return [text, writing].filter(Boolean).join("\n") || NO_CHANGE;
    },
    ...TURN_ACTIONS,
  },
};

/** A tool as the client is shown it: its schema's `action` lists the actions it has, never more or fewer. */
function described(tool: Tool): Tool {
  const action = { type: "string", enum: Object.keys(tool.actions) };
  return {
    ...tool,
    inputSchema: { ...tool.inputSchema, properties: { action, ...tool.inputSchema.properties } },
  };
}

/** sideco_cards: its verbs, and the agent's own last gesture taken back or put back (T463); a move to a new board (T366). */
const cards = tool(CARDS);
const move = cards.actions.move;

export const TOOLS: readonly Tool[] = [
  BOARDS,
  { ...cards, actions: { ...cards.actions, ...TAKE_BACK, ...(move && { move: orNewBoard(move) }) } },
  tool(LINKS),
  tool(NOTES),
  BATCH,
  TURN,
].map(described);

/** The actions that only read (T463): a call to one can be sent again when its answer was lost. */
const READING: Readonly<Record<string, readonly string[]>> = {
  sideco_boards: ["list", "show", "find", "url"],
};

export const readsOnly = (tool: unknown, action: unknown): boolean =>
  typeof tool === "string" && typeof action === "string" && (READING[tool]?.includes(action) ?? false);

/** One tool call's text, or why the tool could not answer: the agent reads both. */
export async function runTool(
  tool: Tool,
  context: ToolContext,
  args: Args,
): Promise<{ text: string; isError: boolean }> {
  const action = text(args, "action") ?? "";
  const run = tool.actions[action];
  if (!run)
    return {
      text: `${tool.name} has no action "${action}": ${Object.keys(tool.actions).join(", ")}`,
      isError: true,
    };
  try {
    return { text: await run(context, args), isError: false };
  } catch (error) {
    if (error instanceof Refused || error instanceof CommandError)
      return { text: error.message, isError: true };
    throw error;
  }
}

/** How an MCP client reads the rest of a reading: by the tool's arguments, not the command line's flags (T577). */
const MCP_MORE: ReadMore = {
  card: "show with the card",
  details: "show with details: true",
  resolved: "resolved: true",
};

function show({ hub, session }: ToolContext, args: Args): string {
  const ws = hub.workspace;
  const given = text(args, "card");
  const card = asElementId(given ?? "");
  if (given !== undefined && !card)
    throw new Refused(`no card "${given}": a card id is its letters and number, as show gives it (E1, C2)`);
  const board = boardOf(ws, text(args, "board"), [card]);
  checkShow(Boolean(card), {
    details: args.details === true,
    brief: args.brief === true,
    resolved: args.resolved === true,
  });
  const shown = card
    ? describeCard(board, card, ws, args.resolved === true, MCP_MORE)
    : describeBoard(
        board,
        {
          lane: text(args, "lane"),
          col: typeof args.col === "number" ? args.col : undefined,
          brief: args.brief === true,
          details: args.details === true,
          notes: args.notes === true,
        },
        MCP_MORE,
      );
  // Reading a board is following it, as `sideco show` does.
  hub.dispatch([{ kind: "follow", boards: [board.id] }], { actor: "agent", session });
  // An image a detail cites, by the path the agent reads it at (T345).
  return filesAt(shown, hub.dataDir);
}
