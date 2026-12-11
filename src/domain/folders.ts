/**
 * The folders of a project's boards (T520): a name a board carries, one level deep. A folder is no thing of its own:
 * it is there while a board carries it, and goes with the last one taken out.
 */

import { type Command, CommandError } from "./commands.ts";
import type { BoardEvent } from "./events.ts";
import { fold } from "./find.ts";
import { noBoard } from "./guards.ts";
import { spanning } from "./undo-across.ts";
import { findBoard, type Workspace } from "./workspace.ts";

type RenameFolder = Extract<Command, { kind: "rename-folder" }>;
type FileBoards = Extract<Command, { kind: "file-boards" }>;

export interface Filed {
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

/** The boards a folder holds, in the project's order. */
export const boardsIn = <T extends Filed>(boards: readonly T[], folder: string): T[] =>
  boards.filter((board) => board.folder === folder);

/** The boards a folder holds, refused where none carries it, naming those there are. */
function filedIn(ws: Workspace, folder: string): Filed[] {
  const filed = boardsIn(ws.boards, folder);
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
  // One gesture a board, marked as one renaming: one undo takes it all back (T692).
  return spanning(
    ws,
    filed.map((board): BoardEvent => ({ event: "BoardFoldered", board: board.id, folder: cmd.to })),
  );
}

/**
 * Boards chosen filed in one folder (S533, D89): each filed, one gesture a board, marked as one filing, as a
 * renaming is (T692): one undo on any of them takes it all back. One there already is left as it is.
 */
export function fileBoards(ws: Workspace, cmd: FileBoards): BoardEvent[] {
  const boards = cmd.boards.map((id) => {
    const board = findBoard(ws, id);
    if (!board) throw noBoard(ws, id);
    return board;
  });
  return spanning(
    ws,
    boards
      .filter((board) => (board.folder ?? "") !== cmd.folder)
      .map((board): BoardEvent => ({ event: "BoardFoldered", board: board.id, folder: cmd.folder })),
  );
}

/** A folder's name folded as the palette finds words, its spaces too: two that differ by no more meet. */
const folded = (name: string): string => fold(name).replace(/\s+/g, " ").trim();

/** The folders there: their names, and by their folded names the first of each, what a new name is looked up in. */
function lookUp(boards: readonly Filed[]): { names: Set<string>; folded: Map<string, string> } {
  const names = foldersOf(boards);
  const byFolded = new Map<string, string>();
  for (const name of names) if (!byFolded.has(folded(name))) byFolded.set(folded(name), name);
  return { names: new Set(names), folded: byFolded };
}

/** The folder there already that a new name nearly is (T688, D81): taken all the same, but said; none, undefined. */
export function nearFolder(
  boards: readonly Filed[],
  name: string,
  there = lookUp(boards),
): string | undefined {
  if (!name || there.names.has(name)) return undefined;
  return there.folded.get(folded(name));
}

/** The folder a command files a board in, or renames one to: what a near name is looked for in. */
function folderNamed(command: Command): string | undefined {
  if (command.kind === "folder" || command.kind === "create-board" || command.kind === "file-boards")
    return command.folder;
  return command.kind === "rename-folder" ? command.to : undefined;
}

/** What a batch is warned of, read before it: each folder it names that nearly is one there, naming that one. */
export function nearFolders(ws: Workspace, commands: readonly Command[]): string[] {
  // Each name once: a batch that files three boards in it is warned once.
  const named = [...new Set(commands.map(folderNamed).filter((name) => name !== undefined))];
  if (named.length === 0) return [];
  const there = lookUp(ws.boards);
  return named.flatMap((name) => {
    const near = nearFolder(ws.boards, name, there);
    return near === undefined ? [] : [`folder "${name}" is new; "${near}" is there already: the same one?`];
  });
}

/** What a new name does, said under the field before it is sent; a plain renaming, nothing. */
export type RenameOutcome = "same" | "plain" | "empties" | "joins";

/** What renaming `folder` to `to` does among the project's folders (T699): the page says it before it is sent. */
export function outcomeOf(folders: readonly string[], folder: string, to: string): RenameOutcome {
  if (to === folder) return "same";
  if (to === "") return "empties";
  return folders.includes(to) ? "joins" : "plain";
}
