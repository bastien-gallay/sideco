/**
 * `sideco undo` and `sideco redo`: the author's own last gesture on a board,
 * taken back or put back, and said by its name.
 */
import { decide } from "../domain/decide.ts";
import { ACTORS, type Actor } from "../domain/events.ts";
import { findBoard, type Workspace } from "../domain/workspace.ts";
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

/**
 * What an undo or a redo does, said: the gesture by its name, and both boards when it
 * takes back a move to another board with its other half (T442). Decided on the
 * journal as read here; a dry run says a refusal too.
 */
export function said(
  ws: Workspace,
  command: { kind: "undo" | "redo"; board: string },
  actor: Actor,
  dryRun: boolean,
): string {
  const kept = findBoard(ws, command.board) ?? ws.removed.find((b) => b.id === command.board);
  const gesture = kept?.trails[actor]?.[command.kind].at(-1);
  const decision = dryRun ? decide(ws, command, { actor }) : safely(() => decide(ws, command, { actor }));
  if (dryRun && decision?.refused) return `would be refused: ${decision.refused.replace(/^refused: /, "")}`;
  const boards = new Set(
    decision?.events.flatMap((e) => ("board" in e && typeof e.board === "string" ? [e.board] : [])),
  );
  const both = boards.size > 1 ? `, on ${[...boards].join(" and ")}` : "";
  const verb = dryRun ? `would ${command.kind}` : command.kind === "undo" ? "undid" : "redid";
  return `${verb} seq ${gesture?.seq}: ${gesture?.name}${both}`;
}

/** The decision, or nothing when the journal as read here refuses it: the companion says why. */
function safely<T>(decided: () => T): T | undefined {
  try {
    return decided();
  } catch {
    return undefined;
  }
}

/** `--as` names one of the authors; anything else is a mistake said in words. */
function asAuthor(name: string): Actor {
  const actor = ACTORS.find((a) => a === name);
  if (!actor) throw new UsageError(`--as is one of: ${ACTORS.join(", ")}`);
  return actor;
}
