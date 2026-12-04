/**
 * Sideco as one binary, built by bun build --compile (S49, T447): its build
 * says it is one, calls itself to start the companion, and serves the page it
 * was built with.
 */
import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { isBinary, ownBin, selfCode, selfCommand, selfDir } from "../../src/self.ts";
import { buildPage } from "../../src/server/page.ts";

describe("a binary", () => {
  const binary = { binary: true, execPath: "/opt/sideco/sideco" };
  const sources = { binary: false, execPath: "/bin/bun" };
  const repo = join(import.meta.dir, "..", "..");

  test("is told by its build, not guessed: from the sources, Sideco is none", () => {
    expect(isBinary()).toBe(false);
  });

  test("starts the companion by calling itself, with no script to run", () => {
    expect(selfCommand(["serve", "--root", "/p"], binary)).toEqual([
      "/opt/sideco/sideco",
      "serve",
      "--root",
      "/p",
    ]);
  });

  test("from the sources, Bun runs the entry point", () => {
    expect(selfCommand(["serve"], sources)).toEqual([
      "/bin/bun",
      join(repo, "src", "cli", "main.ts"),
      "serve",
    ]);
  });

  test("puts on a session's PATH the folder it sits in, the sources' bin otherwise", () => {
    expect(selfDir(binary)).toBe("/opt/sideco");
    expect(selfDir(sources)).toBe(join(repo, "bin"));
  });

  test("is what a status line or agy calls, and what says the code changed", () => {
    expect(ownBin(binary)).toBe("/opt/sideco/sideco");
    expect(ownBin(sources)).toBe(join(repo, "bin", "sideco"));
    expect(selfCode(binary)).toBe("/opt/sideco/sideco");
    expect(selfCode(sources)).toBe(join(repo, "src"));
  });
});

describe("the page", () => {
  test("is made of the sources it is given: a binary's, built with it", async () => {
    const page = await buildPage("en", {
      html: '<html lang="en"><meta name="sideco-build" content=""><style>/*__STYLES__*/</style><script>/*__SCRIPT__*/</script>',
      styles: "body{}",
      script: "go()",
      worker: "w()",
    });
    expect(page.html).toContain("<style>body{}</style><script>go()</script>");
    expect(page.worker).toBe("w()");
  });
});
