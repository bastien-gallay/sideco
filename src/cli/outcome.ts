/** What one board command prints, from the command line: the thing the caller needs next. */
import { parseCommand } from "../domain/commands.ts";
import { describeCopy, describeDone, moveSaid } from "../domain/describe.ts";
import type { Workspace } from "../domain/workspace.ts";
import type { Action } from "./argv.ts";
import type { Posted } from "./client.ts";

/** What one board command prints: the thing the caller needs next. */
export function outcome(action: Action, done: Posted, url: string, before?: Workspace): string {
  const { command } = action;
  if (command.kind === "create-board") return `${action.board} (${url}/#/b/${action.board})`;
  if (command.kind === "remove-board") return `removed board ${command.board}`;
  const copied = before ? parseCommand(command) : undefined;
  if (before && copied?.kind === "copy") return describeCopy(before, copied, done.minted[0]);
  if (before && copied?.kind === "transfer")
    return [describeDone(undefined, done.seq), ...moveSaid(before, copied)].join("\n");
  return describeDone(done.minted[0], done.seq);
}
