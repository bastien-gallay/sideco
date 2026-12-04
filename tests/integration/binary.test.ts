/**
 * The binary for this machine, built as a release builds it (T447): it answers
 * --version, then starts its own companion and makes a board in an empty
 * folder, with no Bun beside it to run the sources.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pkg from "../../package.json";
import { buildBinary, hostTarget } from "../../scripts/build-binaries.ts";
import { ran } from "../ran.ts";

let dir: string;
let binary: string;
let root: string;

beforeAll(async () => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "sideco-binary-")));
  // Bun writes the binary beside the folder it runs in, then moves it: built from there, nothing is left behind.
  const here = process.cwd();
  process.chdir(dir);
  try {
    binary = await buildBinary(hostTarget(), join(dir, "sideco"));
  } finally {
    process.chdir(here);
  }
  root = join(dir, "project");
}, 120_000);

afterAll(async () => {
  // Its own home, so its own companion: closing this project stops it, and no other.
  if (existsSync(root)) await run(["close"], root);
  rmSync(dir, { recursive: true, force: true });
});

const run = (args: string[], cwd = dir) =>
  ran([binary, ...args], {
    cwd,
    env: {
      // No Bun on the PATH: the binary has to stand alone.
      PATH: "/usr/bin:/bin",
      HOME: dir,
      SIDECO_HOME: join(dir, ".home"),
      SIDECO_PORT: "0",
      BROWSER: "true",
      CLAUDE_CODE_SESSION_ATTENDED: "1",
    },
    deadlineMs: 25_000,
  });

test("says its version", async () => {
  const said = await run(["--version"]);
  expect(said.code).toBe(0);
  expect(said.out.trim()).toBe(pkg.version);
});

test("starts its companion, serves the page it was built with, and makes a board in an empty folder", async () => {
  mkdirSync(root);
  expect((await run(["init"], root)).code).toBe(0);
  const made = await run(["board", "new", "Essai", "--format", "kanban", "--id", "essai"], root);
  expect(made.err).toBe("");
  expect(made.code).toBe(0);
  const shown = await run(["show", "essai"], root);
  expect(shown.out).toContain("essai");
  const address = (await run(["url"], root)).out.trim();
  const page = await (await fetch(address)).text();
  expect(page).toContain('<meta name="sideco-build" content="');
  expect(page).not.toContain("/*__SCRIPT__*/");
}, 60_000);
