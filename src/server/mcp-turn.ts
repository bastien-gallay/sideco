/**
 * sideco_turn's actions beyond changes (ADR 0001, D8; T351): focus points at cards, pass hands
 * the turn to the human with one question, wait listens for the human's send. They speak as
 * `sideco focus`, `sideco pass` and `sideco wait` do, and are checked as the command line's are.
 *
 * wait listens 150 s at most: agy cuts a tool call at 180 s, and an agent told nothing came
 * calls it again, or carries on.
 */
import { holderOf } from "../domain/choose-board.ts";
import { type Command, parseCommand } from "../domain/commands.ts";
import { asElementId } from "../domain/ids.ts";
import { type Args, chosen, text } from "./mcp-args.ts";
import type { ToolContext } from "./mcp-tools.ts";

/** What wait says when the user sent without changing anything. */
const SENT_AS_IS = "the user handed you the turn, with no change";

/** The longest a wait listens. */
export const WAIT_MS = 150_000;

/** How long a wait asked for `seconds` listens: never past WAIT_MS, never below nothing. */
export function waitMs(seconds: unknown): number {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) return WAIT_MS;
  return Math.min(Math.max(seconds * 1000, 0), WAIT_MS);
}

/** The words sideco_turn takes besides its action, merged into its schema. */
export const TURN_PROPERTIES: Record<string, unknown> = {
  board: {
    type: "string",
    description: "focus, pass: a board id; by default the cards' board, or the only one.",
  },
  cards: {
    type: "array",
    items: { type: "string" },
    description: "focus: the cards to point at (E1, C2…); none clears the focus.",
  },
  why: { type: "string", description: "focus: why these cards, in a few words." },
  question: { type: "string", description: "pass: the one question the user answers on the board." },
  seconds: { type: "number", description: "wait: how long to listen, 150 at most (the default)." },
};

const cardsOf = (args: Args): string[] =>
  Array.isArray(args.cards) ? args.cards.filter((card): card is string => typeof card === "string") : [];

/** One command run as the agent of this session, as `sideco` runs it: checked first, then said as `ok (seq N)`. */
function run({ hub, session }: ToolContext, raw: Record<string, unknown>): string {
  const command: Command = parseCommand(raw);
  hub.dispatch([command], { actor: "agent", session });
  return `ok (seq ${hub.workspace.seq})`;
}

export const TURN_ACTIONS = {
  focus: async (context: ToolContext, args: Args): Promise<string> => {
    const ids = cardsOf(args);
    const first = asElementId(ids[0] ?? "");
    const ws = context.hub.workspace;
    const board = chosen(ws, text(args, "board") ?? (first ? holderOf(ws, first) : undefined));
    return run(context, { kind: "focus", board: board.id, ids, reason: text(args, "why") });
  },
  pass: async (context: ToolContext, args: Args): Promise<string> => {
    const board = chosen(context.hub.workspace, text(args, "board"));
    return run(context, { kind: "pass", board: board.id, to: "human", message: text(args, "question") });
  },
  wait: async ({ hub, session }: ToolContext, args: Args): Promise<string> => {
    const outcome = await hub.waitForTurn(session, waitMs(args.seconds));
    if (outcome === "passed") return hub.changesFor(session, true).text || SENT_AS_IS;
    return `no hand-over yet (${outcome}); call sideco_turn with action wait again, or carry on`;
  },
};
