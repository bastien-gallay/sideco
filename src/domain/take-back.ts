/**
 * What an undo or a redo does, said in the words of the CLI that did the gesture: the command line
 * and the MCP tools say it alike (T463).
 */
import { decide } from "./decide.ts";
import type { Who } from "./undo.ts";
import { whoseTrail } from "./undo.ts";
import { findBoard, type Workspace } from "./workspace.ts";

/**
 * What an undo or a redo does, said: the gesture by its name, and both boards when it
 * takes back a move to another board with its other half (T442). Decided on the
 * journal as read here; a dry run says a refusal too.
 */
export function said(
  ws: Workspace,
  command: { kind: "undo" | "redo"; board: string },
  who: Who,
  dryRun: boolean,
): string {
  const kept = findBoard(ws, command.board) ?? ws.removed.find((b) => b.id === command.board);
  const gesture = kept?.trails[whoseTrail(who)]?.[command.kind].at(-1);
  const decision = dryRun ? decide(ws, command, who) : safely(() => decide(ws, command, who));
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
