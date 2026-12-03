/**
 * Which board a command means, as the command line and the MCP tools both say it:
 * the one it names, else the only one there is. Each caller turns a refusal into its
 * own kind of error, and the command line reads SIDECO_BOARD first.
 */
import { type Board, findBoard, findElement, type Workspace } from "./workspace.ts";

/** The board `id` names, else the only board; or why there is none, in words that list the boards. */
export function boardChoice(ws: Workspace, id: string | undefined): Board | string {
  const chosen = id ?? (ws.boards.length === 1 ? ws.boards[0]?.id : undefined);
  const known = `(boards: ${ws.boards.map((b) => b.id).join(", ") || "none yet"})`;
  if (!chosen) return `which board? ${known}`;
  return findBoard(ws, chosen) ?? `no board "${chosen}" ${known}`;
}

/** The board that holds `card`, when only one does. */
export function holderOf(ws: Workspace, card: string): string | undefined {
  const holding = ws.boards.filter((b) => findElement(b, card));
  return holding.length === 1 ? holding[0]?.id : undefined;
}

/** The board a card was removed from, when no board holds it now and only one removed it (T402). */
export function retiredFrom(ws: Workspace, card: string): string | undefined {
  if (ws.boards.some((b) => findElement(b, card))) return undefined;
  const retiring = ws.boards.filter((b) => b.retired.includes(card));
  return retiring.length === 1 ? retiring[0]?.id : undefined;
}

/** The board that holds the note `id`, when only one does. */
export function noteHolderOf(ws: Workspace, id: string): string | undefined {
  const holding = ws.boards.filter((b) => b.notes.some((n) => n.id === id));
  return holding.length === 1 ? holding[0]?.id : undefined;
}
