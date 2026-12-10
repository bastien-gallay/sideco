/**
 * A new board, its id free on the workspace (the slug of its title, or that slug with the first free number), and
 * one made from cards chosen (T366): of the same workshop, it takes them under their ids, as `move --to-board`
 * does. Sent as one gesture, one undo takes back both the cards' move and the board (undo.ts).
 */
import type { Command } from "./commands.ts";
import { slugify } from "./ids.ts";
import { type Board, findBoard, type Workspace } from "./workspace.ts";

/**
 * A board made with its title: its id made from the title, an event storming, unless they are given (T463);
 * `origin`, the card it details (S13); `folder`, the one it is made in (T687).
 */
export function boardMade(
  title: string,
  { id, format, origin, folder }: { id?: string; format?: string; origin?: string; folder?: string } = {},
): Command {
  const board = id ?? slugify(title);
  return {
    kind: "create-board",
    board,
    title,
    format: format ?? "event-storming",
    ...(origin ? { origin } : {}),
    ...(folder !== undefined ? { folder } : {}),
  };
}

/** A board id not in use yet, nor a removed board's, which an undo may bring back: the slug, or with a number. */
export function freeBoardId(ws: Workspace, slug: string): string {
  const taken = (id: string) => findBoard(ws, id) !== undefined || ws.removed.some((b) => b.id === id);
  if (!taken(slug)) return slug;
  for (let n = 2; ; n++) {
    const candidate = `${slug.slice(0, 36)}-${n}`;
    if (!taken(candidate)) return candidate;
  }
}

/** The new board's id, and the commands that make it of `from`'s workshop and move the cards there, together. */
export function boardFrom(
  ws: Workspace,
  from: Board,
  ids: readonly string[],
  title: string,
): { board: string; commands: Command[] } {
  const board = freeBoardId(ws, slugify(title));
  return {
    board,
    commands: [
      {
        kind: "create-board",
        board,
        title,
        format: from.format,
        ...(from.folder ? { folder: from.folder } : {}),
      },
      { kind: "transfer", board: from.id, ids: [...ids], to: board },
    ],
  };
}

/** What a move to a new board says, on the command line and to the tools alike. */
export const movedToNew = (ids: readonly string[], board: string, format: string): string =>
  `moved ${ids.join(", ")} to the new board ${board} (${format})`;
