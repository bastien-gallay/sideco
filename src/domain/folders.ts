/**
 * The folders of a project's boards (T520): a name a board carries, one level deep. A folder is no thing of its own:
 * it is there while a board carries it, and goes with the last one taken out.
 */
import type { Command } from "./commands.ts";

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
  const shelves = new Map<string, T[]>();
  for (const board of boards) {
    const folder = board.folder ?? "";
    shelves.set(folder, [...(shelves.get(folder) ?? []), board]);
  }
  return [...shelves]
    .map(([folder, filed]) => ({ folder, boards: filed }))
    .sort((a, b) => (a.folder === "" ? -1 : b.folder === "" ? 1 : a.folder.localeCompare(b.folder)));
}

/** The names of the folders the boards carry, by name: what a board can be filed in. */
export const foldersOf = (boards: readonly Filed[]): string[] =>
  byFolder(boards)
    .map((shelf) => shelf.folder)
    .filter(Boolean);

/** An archive with no folder yet goes in its source's (T520): nothing else ties them. */
export function filedWith(from: Filed, to: Filed): Command[] {
  return from.folder && !to.folder ? [{ kind: "folder", board: to.id, folder: from.folder }] : [];
}
