/**
 * `sideco undo` and `sideco redo`: the author's own last gesture on a board,
 * taken back or put back, and said by its name.
 */
import { ACTORS, type Actor } from "../domain/events.ts";
import { said } from "../domain/take-back.ts";
import type { Workspace } from "../domain/workspace.ts";
import { UsageError } from "./argv.ts";
import type { Posted } from "./client.ts";

/**
 * Undo or redo, named: the gesture is said in the words of the CLI that did it.
 * With `--dry-run`, the same decision is made on the journal as read here, and
 * nothing is written. `as` names the author whose gesture it is.
 */
export async function takeBack(
  command: { kind: "undo" | "redo"; board: string },
  ws: Workspace,
  as: string,
  dryRun: boolean,
  send: (command: { kind: "undo" | "redo"; board: string }) => Promise<Posted>,
): Promise<number> {
  const actor = asAuthor(as);
  if (dryRun) {
    console.log(said(ws, command, actor, true));
    return 0;
  }
  const line = said(ws, command, actor, false);
  await send(command);
  console.log(line);
  return 0;
}

/** `--as` names one of the authors; anything else is a mistake said in words. */
function asAuthor(name: string): Actor {
  const actor = ACTORS.find((a) => a === name);
  if (!actor) throw new UsageError(`--as is one of: ${ACTORS.join(", ")}`);
  return actor;
}
