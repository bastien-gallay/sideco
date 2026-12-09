/**
 * sideco_batch (ADR 0001, D4; T350): the actions of sideco_cards, sideco_links and
 * sideco_notes, typed, in one batch: all or nothing, as `sideco apply`. An add or a
 * note named by `alias` is `@alias` to the actions after it. It answers what
 * `sideco apply` prints: how many commands, and the ids they minted, in order.
 */
import { type Command, CommandError } from "../domain/commands.ts";
import { describeApplied, withWarnings } from "../domain/describe.ts";
import { atCommand, BatchError } from "./hub.ts";
import { type Args, text } from "./mcp-args.ts";
import type { Tool, ToolContext } from "./mcp-tools.ts";
import { CARDS, commandFor, LINKS, NOTES, type Writing } from "./mcp-write.ts";
import { Refused } from "./refused.ts";

const IN_A_BATCH: Record<string, Writing> = { cards: CARDS, links: LINKS, notes: NOTES };
const NAMES = Object.keys(IN_A_BATCH).join(", ");

/** One action of the batch, as the command it stands for. */
function commandOf({ hub }: ToolContext, item: unknown, board?: string, before?: Command): Command {
  const args = (typeof item === "object" && item !== null ? item : {}) as Args;
  const name = text(args, "tool") ?? "";
  const writing = IN_A_BATCH[name];
  if (!writing) throw new CommandError(`no tool "${name}" in a batch: ${NAMES}`);
  const action = text(args, "action") ?? "";
  const build = writing.builds[action];
  if (!build)
    throw new CommandError(`${name} has no action "${action}": ${Object.keys(writing.builds).join(", ")}`);
  const otherwise = before && "board" in before ? before.board : undefined;
  return commandFor(hub.workspace, writing, build, args, board, otherwise);
}

function apply(context: ToolContext, args: Args): string {
  const items = Array.isArray(args.actions) ? args.actions : [];
  if (items.length === 0)
    throw new Refused(`apply needs actions: a list of {tool, action, …}, tool ${NAMES}`);
  const board = text(args, "board");
  try {
    const commands: Command[] = [];
    for (const [index, item] of items.entries())
      commands.push(atCommand(index, () => commandOf(context, item, board, commands.at(-1))));
    const done = context.hub.dispatch(commands, { actor: "agent", session: context.session });
    const said = describeApplied(commands.length, context.hub.workspace.seq, done.minted);
    return withWarnings(said, done.warnings);
  } catch (error) {
    // A refusal says which action it was, counted from 1.
    if (error instanceof BatchError) throw new Refused(`action ${error.index + 1}: ${error.message}`);
    throw error;
  }
}

export const BATCH: Tool = {
  name: "sideco_batch",
  description:
    "Write several things on Sideco boards at once, as `sideco apply`: all or nothing. actions: a list of {tool, action, …}, tool cards, links or notes, each with that tool's arguments. An add, a note, or a sequence's message link with an alias is @alias to the actions after it. Answers the ids minted, in order. Five to nine cards a batch, so the user watches the board grow.",
  inputSchema: {
    type: "object",
    properties: {
      board: { type: "string", description: "The board every action is on, unless it names its own." },
      actions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            tool: {
              type: "string",
              enum: Object.keys(IN_A_BATCH),
              description: "The tool the action is of.",
            },
            action: { type: "string", description: "The action, as that tool names it." },
          },
          required: ["tool", "action"],
        },
        description: "The actions, in order, each with its tool's arguments beside tool and action.",
      },
    },
    required: ["action", "actions"],
  },
  actions: { apply },
};
