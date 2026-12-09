/**
 * A release prepared by one command (T627): the version in each file that says it, [Unreleased] made the version's
 * section, dated, and its link at the foot of the CHANGELOG. The summary of the version stays to be written by hand.
 *
 *   bun scripts/bump-version.ts X.Y.Z [YYYY-MM-DD]   the date defaults to today's
 */
import { readFileSync, writeFileSync } from "node:fs";

const inJson = (v: string) => `"version": "${v}"`;

/** The files that say the version, besides the CHANGELOG, and how each says it. */
export const SAYINGS: Record<string, (version: string) => string> = {
  "package.json": inJson,
  ".claude-plugin/plugin.json": inJson,
  ".claude-plugin/marketplace.json": inJson,
  "README.md": (v) => `version ${v},`,
};
export const VERSION_FILES = Object.keys(SAYINGS);

const RELEASES = "https://github.com/bastien-gallay/sideco/releases/tag";

function currentVersion(packageJson: string): string {
  const version = JSON.parse(packageJson).version;
  if (typeof version !== "string") throw new Error("package.json says no version");
  return version;
}

function changelogFor(changelog: string, version: string, date: string): string {
  if (changelog.includes(`## [${version}]`)) throw new Error(`the CHANGELOG already holds ${version}`);
  const head = "## [Unreleased]\n";
  const start = changelog.indexOf(head);
  const next = changelog.indexOf("\n## [", start);
  if (start < 0 || changelog.slice(start + head.length, next < 0 ? undefined : next).trim() === "") {
    throw new Error("nothing in [Unreleased] to release");
  }
  const link = `[${version}]: ${RELEASES}/v${version}\n`;
  const withSection = changelog.replace(head, `${head}\n## [${version}] - ${date}\n`);
  const links = withSection.search(/^\[\d+\.\d+\.\d+[^\]]*\]: /m);
  return links < 0 ? `${withSection}\n${link}` : withSection.slice(0, links) + link + withSection.slice(links);
}

/** The files of a release of `version`, from those of the one before. */
export function bump(files: Record<string, string>, version: string, date: string): Record<string, string> {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`${version}: a version is X.Y.Z`);
  const current = currentVersion(files["package.json"] ?? "{}");
  const out: Record<string, string> = {};
  for (const [file, saying] of Object.entries(SAYINGS)) {
    const text = files[file] ?? "";
    const said = saying(current);
    if (!text.includes(said)) throw new Error(`${file} does not say ${said}`);
    out[file] = text.replaceAll(said, saying(version));
  }
  out["CHANGELOG.md"] = changelogFor(files["CHANGELOG.md"] ?? "", version, date);
  return out;
}

if (import.meta.main) {
  const [version = "", date = new Date().toLocaleDateString("sv")] = process.argv.slice(2);
  const files = Object.fromEntries([...VERSION_FILES, "CHANGELOG.md"].map((f) => [f, readFileSync(f, "utf8")]));
  try {
    for (const [file, text] of Object.entries(bump(files, version, date))) writeFileSync(file, text);
  } catch (error) {
    console.error(`bump-version: ${(error as Error).message}`);
    process.exit(1);
  }
  console.log(`${version}, ${date}: write its summary under its heading, then bun run changelog --strict`);
}
