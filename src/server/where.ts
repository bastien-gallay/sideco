/**
 * Where a project's boards and its companion are, read without starting one (T571): the second door of the
 * command line into the server, beside start.ts. A hook goes through this one only, at each tool call of Claude's:
 * what it loads, it loads every time, so this module keeps to the file system and the home of Sideco.
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { homeData, homeDir, isHome } from "./home.ts";
import { Refused } from "./refused.ts";

export { homeDir, idOf, real, register } from "./home.ts";
export { Refused } from "./refused.ts";

/**
 * What the companion and a command line must agree on to talk. A command line
 * refuses a companion that speaks another: raise it when the HTTP contract changes.
 */
export const PROTOCOL = 1;

/**
 * Where a workspace keeps its boards: its own `.sideco/`, or the `.vico/` of a
 * workspace made before the rename, until it is moved; else its folder under
 * the home of Sideco once it is registered there. A root neither holds names
 * the `.sideco/` it would have. The folder that holds the home of Sideco (the
 * user's own, by default) is refused until it is registered: that `.sideco/`
 * is the home, the boards of no project (T573).
 */
export function dataDir(root: string, home = homeDir()): string {
  const dir = boardsDir(root, home);
  if (dir === undefined)
    throw new Refused(`${root} holds the home of Sideco: run sideco init there to give it boards`);
  return dir;
}

/** Whether `root` keeps boards: in its own `.sideco/`, or at home under its id. */
export function kept(root: string, home = homeDir()): boolean {
  const dir = boardsDir(root, home);
  return dir !== undefined && existsSync(dir);
}

function boardsDir(root: string, home: string): string | undefined {
  const current = join(root, ".sideco");
  const theHome = isHome(current, home);
  if (existsSync(current) && !theHome) return current;
  const legacy = join(root, ".vico");
  if (existsSync(legacy)) return legacy;
  return homeData(root, home) ?? (theHome ? undefined : current);
}

export function serverNote(root: string): string {
  return join(dataDir(root), "server.json");
}

/** Where the companion says where it listens: at home, shared by every project. */
export function companionNote(): string {
  mkdirSync(homeDir(), { recursive: true });
  return join(homeDir(), "server.json");
}

export interface CompanionNote {
  url: string;
  port: number;
  pid: number;
  protocol: number;
}

export function readNote(path: string): Partial<CompanionNote> | undefined {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Partial<CompanionNote>;
  } catch {
    return undefined;
  }
}
