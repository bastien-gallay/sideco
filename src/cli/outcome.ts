/** Apart from main.ts, which stands at its cap of lines. */

import { parseCommand } from "../domain/commands.ts";
import { describeCopy, describeDone, moveSaid } from "../domain/describe.ts";
import { folderSaid } from "../domain/folders.ts";
import { linkOf } from "../domain/links.ts";
import type { Workspace } from "../domain/workspace.ts";
import { warnIfOld } from "./address.ts";
import type { Action } from "./argv.ts";
import type { Posted, Server } from "./client.ts";

/** What one board command prints: the thing the caller needs next. */
export function outcome(action: Action, done: Posted, server: Server, before?: Workspace): string {
  const { command } = action;
  // The link `sideco url` gives, which brings the page already open; an older companion is said apart.
  if (command.kind === "create-board" && action.board !== undefined) {
    warnIfOld(server);
    return `${action.board} (${server.url}/${linkOf(server.links, action.board)})`;
  }
  if (command.kind === "remove-board") return `removed board ${command.board}`;
  const copied = before ? parseCommand(command) : undefined;
  if (before && copied?.kind === "copy") return describeCopy(before, copied, done.minted[0]);
  if (before && copied?.kind === "rename-folder")
    return [describeDone(undefined, done.seq), folderSaid(before, copied)].join("\n");
  if (before && copied?.kind === "transfer")
    return [describeDone(undefined, done.seq), ...moveSaid(before, copied)].join("\n");
  return describeDone(done.minted[0], done.seq);
}
