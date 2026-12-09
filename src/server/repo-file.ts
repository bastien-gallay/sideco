/**
 * The file a card's detail names, found in the repository before the system opens
 * it with its own app (T327). Only a file git tracks there: never one outside, nor
 * one the repository keeps out (a `.env`), nor one that would run rather than open.
 */
import { statSync } from "node:fs";
import { extname, join } from "node:path";

/** What the system would run, not show: refused even when the repository tracks it. */
const RUNS = new Set(
  "app bat bash cmd command com csh exe fish jar ksh msi pkg dmg ps1 scpt applescript sh terminal tool workflow zsh url webloc inetloc fileloc"
    .split(" ")
    .map((ext) => `.${ext}`),
);

/** The path as written, without its line (`:12`, `:12:4`, `#L12`) nor a leading `./`. */
function pathOf(asked: string): string {
  return asked
    .replace(/(?::\d+){1,2}$/, "")
    .replace(/#L\d+.*$/, "")
    .replace(/^\.\//, "");
}

/** The files git tracks at `root`: listed once for the several a text cites (T594). */
export function tracked(root: string): string[] {
  const listed = Bun.spawnSync(["git", "ls-files", "-z"], { cwd: root, stdout: "pipe", stderr: "ignore" });
  return listed.exitCode === 0 ? listed.stdout.toString().split("\0").filter(Boolean) : [];
}

/** The absolute path of the file `asked` names in the repository at `root`, or why it is refused. */
export function repoFile(
  root: string,
  asked: string,
  files: readonly string[] = tracked(root),
): { path: string } | { error: string } {
  const wanted = pathOf(asked.trim());
  const outside = { error: `${asked} is not a file of the repository` };
  if (wanted === "" || wanted.startsWith("/") || wanted.split("/").includes("..")) return outside;
  // Written whole, or its end alone (`board-view.ts`) when one tracked file ends so.
  const found = files.includes(wanted) ? [wanted] : files.filter((f) => f.endsWith(`/${wanted}`));
  if (found.length > 1) return { error: `${asked} names ${found.length} files: ${found.sort().join(", ")}` };
  const file = found[0];
  if (!file) return outside;
  const path = join(root, file);
  const stat = statSync(path, { throwIfNoEntry: false });
  if (!stat?.isFile()) return outside;
  if (stat.mode & 0o111 || RUNS.has(extname(file).toLowerCase()))
    return { error: `${asked} would run, not open: refused` };
  return { path };
}
