/**
 * How an MCP tool reads its arguments (ADR 0001): a client sends what its model wrote, so a
 * missing word and an empty one are the same, and a board it names may be none.
 */
import { boardChoice, holderOf, noteHolderOf } from "../domain/choose-board.ts";
import { parseCommand } from "../domain/commands.ts";
import { describeCopy, describeDone } from "../domain/describe.ts";
import type { Board, Workspace } from "../domain/workspace.ts";
import type { ToolContext } from "./mcp-tools.ts";
import { Refused } from "./refused.ts";

export type Args = Record<string, unknown>;

/** A word the call gives, or undefined: an empty string says nothing. */
export const text = (args: Args, key: string): string | undefined =>
  typeof args[key] === "string" && args[key] !== "" ? args[key] : undefined;

/** The board a call means: the one it names, else the only one there is; refused in words that list them. */
export function chosen(ws: Workspace, id: string | undefined): Board {
  const board = boardChoice(ws, id);
  if (typeof board === "string") throw new Refused(board);
  return board;
}

/**
 * The board a call means: the one it names; else the board of the first card or note
 * it gives that only one board holds; else `otherwise`; else the only board.
 */
export function boardOf(
  ws: Workspace,
  named: string | undefined,
  held: readonly (string | undefined)[] = [],
  otherwise?: string,
): Board {
  if (named !== undefined) return chosen(ws, named);
  for (const id of held) {
    const holder = id === undefined ? undefined : (holderOf(ws, id) ?? noteHolderOf(ws, id));
    if (holder) return chosen(ws, holder);
  }
  return chosen(ws, otherwise);
}

/** One command run as the agent of this session, as `sideco` runs it: checked first, then said as the command line says it. */
export function run({ hub, session }: ToolContext, raw: Record<string, unknown>): string {
  const command = parseCommand(raw);
  const done = hub.dispatch([command], { actor: "agent", session });
  // A copy says each card and its copy, as `sideco copy` does (T399).
  if (command.kind === "copy") return describeCopy(hub.workspace, command, done.minted[0]);
  return describeDone(done.minted[0], hub.workspace.seq);
}
