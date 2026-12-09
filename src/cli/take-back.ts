/**
 * `sideco undo` and `sideco redo`: the author's own last gesture on a board,
 * taken back or put back, and said by its name.
 */
import { ACTORS, type Actor } from "../domain/events.ts";
import { said } from "../domain/take-back.ts";
import { agentSessions } from "../domain/undo.ts";
import { type Board, findBoard, type Workspace } from "../domain/workspace.ts";
import { UsageError } from "./argv.ts";
import type { Posted } from "./client.ts";
import { sessionGiven } from "./setting.ts";

/**
 * Undo or redo, named: the gesture is said in the words of the CLI that did it.
 * With `--dry-run`, the same decision is made on the journal as read here, and
 * nothing is written. `as` names the author whose gesture it is; an agent's is its
 * session's (T610): the one given, else the only one with gestures on the board.
 */
export async function takeBack(
  command: { kind: "undo" | "redo"; board: string },
  ws: Workspace,
  as: string,
  flags: ReadonlyMap<string, string>,
  send: (command: { kind: "undo" | "redo"; board: string }, session: string | undefined) => Promise<Posted>,
): Promise<number> {
  const actor = asAuthor(as);
  const given = sessionGiven(flags);
  const board = findBoard(ws, command.board) ?? ws.removed.find((b) => b.id === command.board);
  const who = { actor, session: actor === "agent" && board ? mine(board, given) : given };
  if (flags.has("dry-run")) {
    console.log(said(ws, command, who, true));
    return 0;
  }
  const line = said(ws, command, who, false);
  await send(command, who.session);
  console.log(line);
  return 0;
}

/** The agent's session: the one given, else the only one with gestures on the board; of several, none is guessed. */
function mine(board: Board, given: string | undefined): string | undefined {
  const ones = agentSessions(board);
  if (given !== undefined || ones.length <= 1) return given ?? ones[0];
  throw new UsageError(
    `undo takes back a session's own gestures, and ${ones.length} sessions wrote on "${board.id}": say which with --session ID`,
  );
}

/** `--as` names one of the authors; anything else is a mistake said in words. */
function asAuthor(name: string): Actor {
  const actor = ACTORS.find((a) => a === name);
  if (!actor) throw new UsageError(`--as is one of: ${ACTORS.join(", ")}`);
  return actor;
}
