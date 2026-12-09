/**
 * A release prepared by one command (T627): the version in each file that says it, [Unreleased] made the version's
 * section, dated, and its link at the foot of the CHANGELOG. The summary of the version stays to be written by hand.
 *
 *   bun scripts/bump-version.ts X.Y.Z [YYYY-MM-DD]   the date defaults to today's
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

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

/** A version after another: a greater X.Y.Z, or the same one as a pre-release's (0.5.0 after 0.5.0-rc.6). */
export function isAfter(version: string, current: string): boolean {
  const [core = "", pre] = current.split("-");
  const [a, b] = [version, core].map((v) => v.split(".").map(Number));
  const order = (a ?? []).map((n, i) => n - (b?.[i] ?? 0)).find((d) => d !== 0) ?? 0;
  return order > 0 || (order === 0 && pre !== undefined);
}

function changelogFor(changelog: string, version: string, date: string): string {
  if (changelog.includes(`## [${version}]`) || changelog.includes(`\n[${version}]: `)) {
    throw new Error(`the CHANGELOG already holds ${version}`);
  }
  const head = "## [Unreleased]\n";
  const start = changelog.indexOf(head);
  const next = changelog.indexOf("\n## [", start);
  if (start < 0 || !/^- /m.test(changelog.slice(start + head.length, next < 0 ? undefined : next))) {
    throw new Error("no entry in [Unreleased] to release");
  }
  const link = `[${version}]: ${RELEASES}/v${version}\n`;
  const withSection = changelog.replace(head, `${head}\n## [${version}] - ${date}\n`);
  const links = withSection.search(/^\[\d+\.\d+\.\d+[^\]]*\]: /m);
  return links < 0 ? `${withSection}\n${link}` : withSection.slice(0, links) + link + withSection.slice(links);
}

/** The files of a release of `version`, from those of the one before. */
export function bump(files: Record<string, string>, version: string, date: string): Record<string, string> {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`${version}: a version is X.Y.Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`${date}: a date is YYYY-MM-DD`);
  const current = currentVersion(files["package.json"] ?? "{}");
  if (!isAfter(version, current)) throw new Error(`${version} does not come after ${current}`);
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
  const [version, date = new Date().toLocaleDateString("sv")] = process.argv.slice(2);
  if (version === undefined) {
    console.error("usage: bun scripts/bump-version.ts X.Y.Z [YYYY-MM-DD]");
    process.exit(1);
  }
  const root = join(import.meta.dir, "..");
  try {
    const paths = [...VERSION_FILES, "CHANGELOG.md"];
    const files = Object.fromEntries(paths.map((f) => [f, readFileSync(join(root, f), "utf8")]));
    for (const [file, text] of Object.entries(bump(files, version, date))) writeFileSync(join(root, file), text);
  } catch (error) {
    console.error(`bump-version: ${(error as Error).message}`);
    process.exit(1);
  }
  console.log(`${version}, ${date}: write its summary under its heading, then bun run changelog --strict`);
}
