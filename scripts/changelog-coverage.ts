/**
 * The cards a commit cites since the last tag that the CHANGELOG cites nowhere (T626, D68). A commit cites its cards
 * between parentheses, as "(T613, review)"; a card folded into another's entry is cited in it, as T602 beside T605:
 * no list of exceptions is kept apart. A card a version already holds is covered, as its follow-ups are.
 *
 *   bun scripts/changelog-coverage.ts            names them and exits 0: bun run check, while entries are written
 *   bun scripts/changelog-coverage.ts --strict   exits 1 if there is one: before a release is tagged
 *
 * It reads the clone's tags: the CI's checkout has none, so it runs where the release is prepared.
 */
import { readFileSync } from "node:fs";
import { byIdParts } from "../src/domain/ids.ts";

/** The tasks and stories a text cites, by their whole id, each once. */
export const cardIds = (text: string): Set<string> => new Set(text.match(/\b[ST]\d+\b/g));

/** The cards a commit log cites between parentheses, where a subject names its cards. */
export const citedByCommits = (log: string): Set<string> =>
  cardIds([...log.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]).join(" "));

/** The cards a log cites that the changelog does not, in order of their ids. */
export function uncovered(log: string, changelog: string): string[] {
  const entered = cardIds(changelog);
  return [...citedByCommits(log)].filter((id) => !entered.has(id)).sort(byIdParts);
}

const git = (...args: string[]) => {
  const run = Bun.spawnSync(["git", ...args]);
  return run.success ? run.stdout.toString().trim() : undefined;
};

function main(strict: boolean): number {
  const tag = git("describe", "--tags", "--abbrev=0");
  if (tag === undefined) {
    console.warn("changelog: no tag in this clone, nothing to compare (git fetch --tags)");
    return strict ? 1 : 0;
  }
  const log = git("log", "--format=%s", `${tag}..HEAD`);
  if (log === undefined) {
    console.warn(`changelog: the commits since ${tag} cannot be read (a shallow clone? git fetch --unshallow)`);
    return strict ? 1 : 0;
  }
  const missing = uncovered(log, readFileSync("CHANGELOG.md", "utf8"));
  if (missing.length === 0) {
    console.log(`changelog: every card cited since ${tag} has its entry`);
    return 0;
  }
  console.warn(`changelog: cited since ${tag}, without an entry: ${missing.join(", ")}`);
  console.warn("  write each one's entry, or cite it in the entry that holds it");
  return strict ? 1 : 0;
}

if (import.meta.main) process.exit(main(process.argv.includes("--strict")));
