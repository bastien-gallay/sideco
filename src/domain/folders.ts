/**
 * The folders of a project's boards (T520): a name a board carries, one level deep. A folder is no thing of its own:
 * it is there while a board carries it, and goes with the last one taken out.
 */
import { type Command, CommandError } from "./commands.ts";
import type { BoardEvent } from "./events.ts";
import type { Workspace } from "./workspace.ts";

type RenameFolder = Extract<Command, { kind: "rename-folder" }>;

interface Filed {
  id: string;
  folder?: string;
}

/** A folder and its boards, in the project's order; the boards of no folder have the empty name. */
export interface Shelf<T> {
  folder: string;
  boards: T[];
}

/** The boards by folder: those of none first, then each folder by its name. */
export function byFolder<T extends Filed>(boards: readonly T[]): Shelf<T>[] {
  return [...Map.groupBy(boards, (board) => board.folder ?? "")]
    .map(([folder, filed]) => ({ folder, boards: filed }))
    .sort((a, b) => (a.folder === "" ? -1 : b.folder === "" ? 1 : a.folder.localeCompare(b.folder)));
}

/** The names of the folders the boards carry, by name: what a board can be filed in. */
export const foldersOf = (boards: readonly Filed[]): string[] =>
  [...new Set(boards.flatMap((board) => (board.folder ? [board.folder] : [])))].sort((a, b) =>
    a.localeCompare(b),
  );

/**
 * An archive with no folder yet goes in its source's (T520): nothing else ties them. Before the cards arrive, so
 * that it is one gesture with them there, and one undo on either board takes all back.
 */
export function filedWith(from: Filed, to: Filed | undefined): BoardEvent[] {
  return from.folder && to && !to.folder
    ? [{ event: "BoardFoldered", board: to.id, folder: from.folder }]
    : [];
}

/** The boards a folder holds, refused where none carries it, naming those there are. */
function filedIn(ws: Workspace, folder: string): Filed[] {
  const filed = ws.boards.filter((board) => board.folder === folder);
  if (filed.length === 0) {
    const there = foldersOf(ws.boards);
    throw new CommandError(
      `no folder "${folder}" (${there.length ? `folders: ${there.join(", ")}` : "no folder yet"})`,
    );
  }
  return filed;
}

/**
 * A folder renamed, or emptied by an empty name (T686, D81): each of its boards filed again, one gesture a board,
 * so that an undo on a board takes back that board's. Renamed to one there already, the two folders are one.
 */
export function renameFolder(ws: Workspace, cmd: RenameFolder): BoardEvent[] {
  const filed = filedIn(ws, cmd.folder);
  if (cmd.to === cmd.folder) return [];
  return filed.map((board) => ({ event: "BoardFoldered", board: board.id, folder: cmd.to }));
}

/** What a rename says, read before it: the folder, its new name or emptied, and the boards that moved. */
export function folderSaid(ws: Workspace, cmd: RenameFolder): string {
  const ids = ws.boards.filter((board) => board.folder === cmd.folder).map((board) => board.id);
  const what = cmd.to ? `renamed ${JSON.stringify(cmd.to)}` : "emptied";
  return `folder ${JSON.stringify(cmd.folder)} ${what}: ${ids.length} board${ids.length === 1 ? "" : "s"} (${ids.join(", ")})`;
}
