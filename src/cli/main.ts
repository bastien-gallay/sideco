#!/usr/bin/env bun
/**
 * `sideco`'s entry point, the one bin/sideco and the binaries run. Claude Code runs a hook at each of its tool
 * calls and waits for it: a hook loads hook.ts and what it needs, not the whole command line (T571);
 * tests/unit/hook-budget.test.ts counts it. Every other command loads src/cli/run.ts.
 */
if (import.meta.main) {
  const argv = process.argv.slice(2);
  const code =
    argv[0] === "hook"
      ? await (await import("./hook.ts")).hookFromStdin(argv.includes("--rewake"))
      : await (await import("./run.ts")).main(argv);
  process.exit(code);
}
