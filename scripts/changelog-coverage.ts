/**
 * The cards a commit cites since the last tag and the CHANGELOG's [Unreleased] does not (T626, D68). A card folded
 * into another's entry is cited in it, as T602 beside T605: no list of exceptions is kept apart.
 *
 *   bun scripts/changelog-coverage.ts            names them and exits 0: bun run check, while entries are written
 *   bun scripts/changelog-coverage.ts --strict   exits 1 if there is one: before a release is prepared
 */
import { readFileSync } from "node:fs";

/** The tasks and stories a text cites, by their whole id, each once, in the order met. */
export const cardIds = (text: string): Set<string> => new Set(text.match(/\b[ST]\d+\b/g));

/** The [Unreleased] section of a changelog, up to the next version; empty without one. */
export function unreleased(changelog: string): string {
  const start = changelog.indexOf("## [Unreleased]");
  if (start < 0) return "";
  const next = changelog.indexOf("\n## [", start + 1);
  return changelog.slice(start, next < 0 ? undefined : next);
}

const byId = (a: string, b: string) =>
  a.charAt(0).localeCompare(b.charAt(0)) || Number(a.slice(1)) - Number(b.slice(1));

/** The cards the commits' subjects cite that [Unreleased] does not: stories, then tasks, by number. */
export function uncovered(subjects: string[], changelog: string): string[] {
  const entered = cardIds(unreleased(changelog));
  return [...cardIds(subjects.join("\n"))].filter((id) => !entered.has(id)).sort(byId);
}

const git = (...args: string[]) => {
  const run = Bun.spawnSync(["git", ...args]);
  return run.success ? run.stdout.toString().trim() : undefined;
};

if (import.meta.main) {
  const strict = process.argv.includes("--strict");
  const tag = git("describe", "--tags", "--abbrev=0");
  if (tag === undefined) {
    console.log("changelog: no tag in this clone, nothing to compare");
    process.exit(strict ? 1 : 0);
  }
  const subjects = git("log", "--format=%s", `${tag}..HEAD`)?.split("\n") ?? [];
  const missing = uncovered(subjects, readFileSync("CHANGELOG.md", "utf8"));
  if (missing.length === 0) {
    console.log(`changelog: every card cited since ${tag} has its entry in [Unreleased]`);
  } else {
    console.warn(`changelog: cited since ${tag}, not in [Unreleased]: ${missing.join(", ")}`);
    console.warn("  write each one's entry, or cite it in the entry that holds it");
  }
  process.exit(strict && missing.length > 0 ? 1 : 0);
}
