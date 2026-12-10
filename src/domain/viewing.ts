/**
 * A board's view (T457): a kanban folded shows each story with its tasks under it. Only a workshop with a kind that
 * splits into another has tasks to fold; the same view again changes nothing.
 */
import { type Command, CommandError } from "./commands.ts";
import type { BoardEvent } from "./events.ts";
import type { Format } from "./formats.ts";
import type { Board } from "./model.ts";

/** A workshop that has tasks to fold under their story: in lanes, with a kind that splits into another. */
export function foldsTasks(format: Format | undefined): boolean {
  if (format?.layout !== "columns" || format.grid) return false;
  return format.types.some((type) => type.leadsTo?.splits === true);
}

/** The view a word asks for, as `sideco view` and the MCP tool write it: folded, plain, or none of the two. */
export function viewOf(word: string | undefined): { view?: "folded" } | undefined {
  if (word === "folded") return { view: "folded" };
  return word === "plain" ? {} : undefined;
}

export function viewing(board: Board, format: Format, cmd: Extract<Command, { kind: "view" }>): BoardEvent[] {
  if (!foldsTasks(format))
    throw new CommandError(`"${board.id}" has no story split into tasks: there is nothing to fold`);
  if (board.view === cmd.view) return [];
  return [{ event: "BoardViewed", board: board.id, ...(cmd.view ? { view: cmd.view } : {}) }];
}
