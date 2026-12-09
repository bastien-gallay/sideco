/**
 * Where the boards of a project live when the project holds no `.sideco/`:
 * under the home of Sideco (`$SIDECO_HOME`, else `~/.sideco`), in a folder
 * named by an id that a registry gives each project once.
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

export function homeDir(env: Record<string, string | undefined> = process.env): string {
  return env.SIDECO_HOME || userHome();
}

/**
 * The home of Sideco, or `~/.sideco` though `$SIDECO_HOME` names another: the
 * boards of every project, never those of the folder that holds it (T573).
 */
export function isHome(dir: string, home: string): boolean {
  const it = real(dir);
  return it === real(home) || it === real(userHome());
}

/** The user's own home of Sideco, whatever `$SIDECO_HOME` says. */
export function userHome(): string {
  return join(homedir(), ".sideco");
}

/**
 * The path with its links followed, as `findRoot` reads it: `/tmp` is
 * `/private/tmp` on macOS. A part not made yet is kept as given, under its
 * nearest parent that exists, read the same way.
 */
export function real(path: string): string {
  const it = resolve(path);
  if (existsSync(it)) return realpathSync(it);
  const parent = dirname(it);
  return parent === it ? it : join(real(parent), basename(it));
}

/** Where the usage journal of the home is kept (T576), and the file whose presence turns it on. */
export const usageDir = (home: string): string => join(home, "usage");
export const usageSwitch = (home: string): string => join(usageDir(home), "on");

const registry = (home: string): string => join(home, "workspaces.json");

/** Each project kept at home, by its real path, with its id. */
export function workspaces(home = homeDir()): Record<string, string> {
  const file = registry(home);
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
  } catch {
    return {};
  }
}

/** The folder of a project kept at home, or undefined when it is not. */
export function homeData(root: string, home = homeDir()): string | undefined {
  const id = workspaces(home)[root];
  return id === undefined ? undefined : join(home, id);
}

/**
 * Gives `root` its id, once: the same project keeps it, two projects never
 * share one. A project that keeps its boards in its own `.sideco/` has one
 * too, so the companion can name its address.
 */
export function idOf(root: string, home = homeDir()): string {
  const known = workspaces(home);
  const id = known[root];
  if (id !== undefined) return id;
  const taken = new Set(Object.values(known));
  let minted = mint(root);
  while (taken.has(minted)) minted = mint(root);
  save({ ...known, [root]: minted }, home);
  return minted;
}

function save(known: Record<string, string>, home: string): void {
  mkdirSync(home, { recursive: true });
  writeFileSync(registry(home), `${JSON.stringify(known, null, 2)}\n`);
}

/** Gives `id` to the folder `to`, its only one now: a project found again at a new path. */
export function rekey(id: string, to: string, home = homeDir()): void {
  const kept = Object.entries(workspaces(home)).filter(([root, known]) => known !== id && root !== to);
  save({ ...Object.fromEntries(kept), [to]: id }, home);
}

/** The project an id was given to. */
export function rootOf(id: string, home = homeDir()): string | undefined {
  return Object.entries(workspaces(home)).find(([, known]) => known === id)?.[0];
}

/** Gives `root` its id and makes its folder at home, where its boards will be. */
export function register(root: string, home = homeDir()): string {
  const dir = join(home, idOf(root, home));
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** The name of the project and six hex digits: readable in the home folder, unique in practice. */
function mint(root: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(3));
  return `${basename(root) || "root"}-${Buffer.from(bytes).toString("hex")}`;
}
