/**
 * The MCP tools (ADR 0001, D4): one per object, each with an `action`. Their answers
 * are the text the command line prints, made by the same code (D5); a tool the agent
 * misuses answers in words that say what it takes. T349 serves the reading ones;
 * sideco_turn's other actions are in mcp-turn.ts; the writing tools come with T350.
 */

import { holderOf } from "../domain/choose-board.ts";
import { CommandError } from "../domain/commands.ts";
import { describeBoard, describeBoards, describeCard } from "../domain/describe.ts";
import { asElementId } from "../domain/ids.ts";
import { describeFind } from "../domain/project-digest.ts";
import type { Hub } from "./hub.ts";
import { type Args, chosen, text } from "./mcp-args.ts";
import { TURN_ACTIONS, TURN_PROPERTIES } from "./mcp-turn.ts";
import { Refused } from "./refused.ts";

/** What a tool runs with: the companion's hub, and the session the call is for (D6). */
export interface ToolContext {
  hub: Hub;
  session: string;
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
    "Read the Sideco boards the user and you edit together. list: every board, one line each. show: one board, or a part of it (lane, col, brief, notes), or one card with its links and threads; reading a board follows it, so you are told the user's changes there. find: the cards that hold every word, on all boards or one.",
  inputSchema: {
    type: "object",
    properties: {
      board: { type: "string", description: "A board id, as list gives it." },
      card: { type: "string", description: "show: one card, by its id (E1, C2…)." },
      lane: { type: "string", description: "show: one lane of a kanban or a retro." },
      col: { type: "integer", minimum: 1, description: "show: one column of a timeline." },
      brief: { type: "boolean", description: "show: the cards without their details." },
      notes: { type: "boolean", description: "show: the open notes and nothing else." },
      words: { type: "string", description: "find: the words every card found holds." },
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
    changes: ({ hub, session }) => hub.changesFor(session, true).text || NO_CHANGE,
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

export const TOOLS: readonly Tool[] = [BOARDS, TURN].map(described);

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

function show({ hub, session }: ToolContext, args: Args): string {
  const ws = hub.workspace;
  const given = text(args, "card");
  const card = asElementId(given ?? "");
  if (given !== undefined && !card)
    throw new Refused(`no card "${given}": a card id is its letters and number, as show gives it (E1, C2)`);
  const board = chosen(ws, text(args, "board") ?? (card ? holderOf(ws, card) : undefined));
  const shown = card
    ? describeCard(board, card)
    : describeBoard(board, {
        lane: text(args, "lane"),
        col: typeof args.col === "number" ? args.col : undefined,
        brief: args.brief === true,
        notes: args.notes === true,
      });
  // Reading a board is following it, as `sideco show` does.
  hub.dispatch([{ kind: "follow", boards: [board.id] }], { actor: "agent", session });
  return shown;
}
