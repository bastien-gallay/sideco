/**
 * How an MCP tool reads its arguments (ADR 0001): a client sends what its model wrote, so a
 * missing word and an empty one are the same, and a board it names may be none.
 */
import { boardChoice } from "../domain/choose-board.ts";
import type { Board, Workspace } from "../domain/workspace.ts";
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
