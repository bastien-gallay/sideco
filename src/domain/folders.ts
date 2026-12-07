/**
 * The folders of a project's boards (T520): a name a board carries, one level deep. A folder is no thing of its own:
 * it is there while a board carries it, and goes with the last one taken out.
 */
import type { BoardEvent } from "./events.ts";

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
