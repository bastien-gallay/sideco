/**
 * A hook's budget, counted (T571, S497): Claude Code waits for PreToolUse and PostToolUse at each tool call, and most
 * of a hook's time went to loading the modules of the whole command line, the server's included: 212 of them.
 * Counted as the modules a hook loads before it runs, its static imports as Bun reads them: the same on any machine,
 * so a gain does not come undone unseen. What it loads only when it must, by `import()`, is not counted.
 */
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const ROOT = join(import.meta.dir, "..", "..");
const reader = new Bun.Transpiler({ loader: "ts" });

/** The modules of the repository `entry` loads before it runs: itself, and its static imports, followed. */
function loaded(entry: string): string[] {
  const seen = new Set<string>();
  const walk = (path: string): void => {
    if (seen.has(path)) return;
    seen.add(path);
    if (!path.endsWith(".ts")) return;
    // A type imported is gone once read: the reader leaves it out.
    const source = readFileSync(path, "utf8").replace(/^#!.*\n/, "");
    for (const { kind, path: to } of reader.scanImports(source)) {
      if (kind !== "import-statement" || to.startsWith("node:")) continue;
      // A package is loaded too: named as it is, so that the budget sees it.
      if (to.startsWith(".")) walk(join(dirname(path), to));
      else seen.add(to);
    }
  };
  walk(join(ROOT, entry));
  return [...seen].map((path) => (path.startsWith("/") ? relative(ROOT, path) : path)).sort();
}

test("the entry point loads nothing before it knows the command, and a hook loads hook.ts", () => {
  expect(loaded("src/cli/main.ts")).toEqual(["src/cli/main.ts"]);
  const source = readFileSync(join(ROOT, "src/cli/main.ts"), "utf8").replace(/^#!.*\n/, "");
  const later = reader
    .scanImports(source)
    .flatMap(({ kind, path }) => (kind === "dynamic-import" ? [path] : []));
  expect(later.sort()).toEqual(["./hook.ts", "./run.ts"]);
  expect(source).toMatch(/"hook"\s*\?\s*await \(await import\("\.\/hook\.ts"\)\)/);
});

test("a hook loads a few dozen modules, none of the server's but where its companion is", () => {
  const modules = loaded("src/cli/hook.ts");
  expect(modules.length).toBeLessThanOrEqual(35);
  expect(modules.filter((path) => !path.startsWith("src/"))).toEqual([]);
  expect(modules.filter((path) => path.startsWith("src/server/"))).toEqual([
    "src/server/home.ts",
    "src/server/refused.ts",
    "src/server/where.ts",
  ]);
});

test("every other command still loads the whole command line, through run.ts", () => {
  expect(loaded("src/cli/run.ts").length).toBeGreaterThan(150);
});
