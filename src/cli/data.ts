/**
 * `sideco data`: the projects whose boards live under the home of Sideco, so
 * none is lost there; `--relink` finds a moved project again, `--move` takes
 * its boards between its own `.sideco/` and the home (T322).
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { join, resolve } from "node:path";
import {
  dataDir,
  homeDir,
  isHome,
  journalBytes,
  register,
  rekey,
  rootOf,
  workspaces,
} from "../server/start.ts";
import type { Args } from "./args.ts";
import { UsageError } from "./argv.ts";
import { findRoot, keepTracesOut } from "./client.ts";
import { closeProject } from "./stop.ts";

/** `sideco data`, `sideco data --relink ID FOLDER`, `sideco data --move`. */
export async function data(args: Args, cwd: string): Promise<string> {
  const id = args.flags.get("relink");
  if (id !== undefined) {
    const given = args.positional[0];
    if (given === undefined) throw new UsageError("--relink ID needs the folder the project moved to");
    return relink(id, resolve(cwd, given));
  }
  if (!args.flags.has("move")) return dataText();
  const root = findRoot(cwd);
  if (root === undefined) throw new UsageError("no Sideco workspace here or above");
  await closeProject(root);
  return moveData(root);
}

export function dataText(home = homeDir()): string {
  const rows = Object.entries(workspaces(home)).map(([root, id]) => {
    const kb = Math.ceil(journalBytes(join(home, id)) / 1024);
    return `  ${id.padEnd(24)} ${`${kb} KB`.padStart(8)}  ${root}${existsSync(root) ? "" : "  (folder gone)"}`;
  });
  return rows.length === 0 ? `no project keeps its boards in ${home}` : `${home}\n${rows.join("\n")}`;
}

/**
 * Gives the id of a project whose folder is gone to the folder it moved to.
 * An id the new folder was given meanwhile goes, with its folder, if it holds no boards.
 */
export function relink(id: string, given: string, home = homeDir()): string {
  const from = rootOf(id, home);
  if (from === undefined) throw new UsageError(`no project has the id ${id}`);
  if (existsSync(from)) throw new UsageError(`${from} is still there; its boards are under ${id}`);
  if (!statSync(given, { throwIfNoEntry: false })?.isDirectory())
    throw new UsageError(`${given} is no folder`);
  const to = realpathSync(given);
  const meanwhile = workspaces(home)[to];
  if (meanwhile !== undefined && journalBytes(join(home, meanwhile)) > 0)
    throw new UsageError(`${to} already keeps its boards under ${meanwhile}`);
  rekey(id, to, home);
  if (meanwhile !== undefined) rmSync(join(home, meanwhile), { recursive: true, force: true });
  return `${id} now belongs to ${to}`;
}

/** Files that belong to where they are, not to the boards: the running companion's note, the repository's ignore list. */
const STAYING = new Set(["server.json", ".gitignore"]);

/**
 * Takes the boards of `root` from its own folder (`.sideco/`, or an older
 * `.vico/`) to the home, or from the home to its `.sideco/`. The companion
 * must have let the project go first: its journal has one writer.
 */
export function moveData(root: string, home = homeDir()): string {
  const own = join(root, ".sideco");
  if (isHome(own, home)) throw new UsageError(`${own} is the home of Sideco itself`);
  const atHome = register(root, home);
  const from = dataDir(root, home);
  const to = from === atHome ? own : atHome;
  if (journalBytes(from) === 0) throw new UsageError(`${root} has no boards to move`);
  if (journalBytes(to) > 0) throw new UsageError(`${to} already holds boards`);
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) if (!STAYING.has(name)) carry(join(from, name), join(to, name));
  if (to === own) keepTracesOut(own);
  else rmSync(from, { recursive: true, force: true });
  return `boards of ${root} moved to ${to}`;
}

/** Moves one file or folder; copied then removed when it goes to another disk. */
function carry(from: string, to: string): void {
  try {
    renameSync(from, to);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
    cpSync(from, to, { recursive: true });
    rmSync(from, { recursive: true, force: true });
  }
}
