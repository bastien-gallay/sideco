/**
 * Sideco as one binary a machine without Bun runs (S49, T447): bun build
 * --compile, one per target, the page built here and carried in, since a
 * binary has no src/web to build it from.
 *
 *   bun scripts/build-binaries.ts [--out dist] [TARGET…]
 *
 * With no target, every one a release ships. Each binary is written as
 * `sideco-<os>-<arch>`, `.exe` on Windows.
 */
import { join } from "node:path";
import { parseArgs } from "../src/cli/args.ts";
import { type PageSources, pageSources } from "../src/server/page.ts";

/** What a release ships: macOS on both chips, Linux on both, Windows on x64. */
export const TARGETS = [
  "bun-darwin-arm64",
  "bun-darwin-x64",
  "bun-linux-x64",
  "bun-linux-arm64",
  "bun-windows-x64",
] as const;

export type Target = (typeof TARGETS)[number];

const isTarget = (name: string): name is Target => (TARGETS as readonly string[]).includes(name);

/** The target of the machine this runs on. */
export function hostTarget(): Target {
  const target = `bun-${process.platform === "win32" ? "windows" : process.platform}-${process.arch}`;
  if (!isTarget(target)) throw new Error(`no binary for ${target}`);
  return target;
}

/** The name a target's binary is given in a release. */
export const binaryName = (target: Target): string =>
  `sideco-${target.replace(/^bun-/, "")}${target.includes("windows") ? ".exe" : ""}`;

const ENTRY = join(import.meta.dir, "..", "src", "cli", "main.ts");

/** Builds one binary at `outfile`, the page's sources carried in (built once for all, when given); gives back its path. */
export async function buildBinary(target: Target, outfile: string, page?: PageSources): Promise<string> {
  const built = await Bun.build({
    entrypoints: [ENTRY],
    compile: { target, outfile },
    minify: true,
    // What tells the binary it is one (src/self.ts), and the page it serves (src/server/page.ts).
    define: { SIDECO_BINARY: "true", SIDECO_PAGE_SOURCES: JSON.stringify(page ?? (await pageSources())) },
  });
  if (!built.success) throw new Error(`${target} did not build:\n${built.logs.join("\n")}`);
  const made = built.outputs[0]?.path;
  if (!made) throw new Error(`${target} built to nothing`);
  return made;
}

async function cli(args: string[]): Promise<void> {
  const { positional, flags } = parseArgs(args);
  const out = flags.get("out") ?? "dist";
  const unknown = positional.filter((name) => !isTarget(name));
  if (unknown.length > 0) throw new Error(`unknown target ${unknown.join(", ")}; known: ${TARGETS.join(", ")}`);
  const targets = positional.length > 0 ? positional.filter(isTarget) : [...TARGETS];
  const page = await pageSources();
  await Promise.all(
    targets.map(async (target) => console.log(`${target}: ${await buildBinary(target, join(out, binaryName(target)), page)}`)),
  );
}

if (import.meta.main) await cli(process.argv.slice(2));
