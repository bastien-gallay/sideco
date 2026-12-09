/**
 * The cards a commit cites since the last tag and the CHANGELOG does not, above that tag's version (T626, D68): in
 * [Unreleased], or in the version a release prepares. A card folded into another's entry is cited in it, as T602
 * beside T605: no list of exceptions is kept apart.
 *
 *   bun scripts/changelog-coverage.ts            names them and exits 0: bun run check, while entries are written
 *   bun scripts/changelog-coverage.ts --strict   exits 1 if there is one: before a release is tagged
 */
import { readFileSync } from "node:fs";
import { byIdParts } from "../src/domain/ids.ts";

/** The tasks and stories a text cites, by their whole id, each once. */
export const cardIds = (text: string): Set<string> => new Set(text.match(/\b[ST]\d+\b/g));

/**
 * The entries written since a version: everything above its heading. A version the changelog has no heading for
 * leaves [Unreleased] alone.
 */
export function entriesSince(changelog: string, version: string): string {
  const at = changelog.indexOf(`\n## [${version}]`);
  if (at >= 0) return changelog.slice(0, at);
  const start = changelog.indexOf("## [Unreleased]");
  if (start < 0) return "";
  const next = changelog.indexOf("\n## [", start + 1);
  return changelog.slice(start, next < 0 ? undefined : next);
}

/** The cards a log cites that the entries do not, in order of their ids. */
export function uncovered(log: string, entries: string): string[] {
  const entered = cardIds(entries);
  return [...cardIds(log)].filter((id) => !entered.has(id)).sort(byIdParts);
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
  const log = git("log", "--format=%s", `${tag}..HEAD`) ?? "";
  const missing = uncovered(log, entriesSince(readFileSync("CHANGELOG.md", "utf8"), tag.replace(/^v/, "")));
  if (missing.length === 0) {
    console.log(`changelog: every card cited since ${tag} has its entry`);
  } else {
    console.warn(`changelog: cited since ${tag}, without an entry: ${missing.join(", ")}`);
    console.warn("  write each one's entry, or cite it in the entry that holds it");
  }
  process.exit(strict && missing.length > 0 ? 1 : 0);
}
