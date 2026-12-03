/**
 * How an MCP tool reads its arguments (ADR 0001): a client sends what its model wrote, so a
 * missing word and an empty one are the same, and a board it names may be none.
 */
import { boardChoice } from "../domain/choose-board.ts";
import { parseCommand } from "../domain/commands.ts";
import { describeDone } from "../domain/describe.ts";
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

/** One command run as the agent of this session, as `sideco` runs it: checked first, then said as the command line says it. */
export function run({ hub, session }: ToolContext, raw: Record<string, unknown>): string {
  const done = hub.dispatch([parseCommand(raw)], { actor: "agent", session });
  return describeDone(done.minted[0], hub.workspace.seq);
}
