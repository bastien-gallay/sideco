import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { repoFile } from "../../src/server/repo-file.ts";

let root: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "sideco-files-"));
  mkdirSync(join(root, "src/web"), { recursive: true });
  mkdirSync(join(root, "docs"), { recursive: true });
  for (const f of ["src/web/board-view.ts", "src/web/a.ts", "docs/a.ts", "docs/guide.md", "run.sh", "tool"])
    writeFileSync(join(root, f), "x");
  writeFileSync(join(root, "untracked.md"), "x");
  writeFileSync(join(root, ".env"), "SECRET=1");
  chmodSync(join(root, "tool"), 0o755);
  const git = (...args: string[]) => Bun.spawnSync(["git", ...args], { cwd: root });
  git("init", "-q");
  git("add", "src", "docs", "run.sh", "tool");
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("the file a detail names, opened only if the repository tracks it (T327)", () => {
  test("a tracked path, its line set aside", () => {
    expect(repoFile(root, "docs/guide.md:12")).toEqual({ path: join(root, "docs/guide.md") });
    expect(repoFile(root, "./docs/guide.md#L3")).toEqual({ path: join(root, "docs/guide.md") });
  });

  test("a name alone, when one tracked file bears it", () => {
    expect(repoFile(root, "board-view.ts")).toEqual({ path: join(root, "src/web/board-view.ts") });
    expect(repoFile(root, "web/board-view.ts:3")).toEqual({ path: join(root, "src/web/board-view.ts") });
    expect(repoFile(root, "a.ts")).toEqual({ error: "a.ts names 2 files: docs/a.ts, src/web/a.ts" });
  });

  test("refused: untracked, outside, a script or a program", () => {
    expect(repoFile(root, "untracked.md")).toEqual({ error: "untracked.md is not a file of the repository" });
    expect(repoFile(root, ".env")).toEqual({ error: ".env is not a file of the repository" });
    expect(repoFile(root, "../etc/hosts")).toEqual({ error: "../etc/hosts is not a file of the repository" });
    expect(repoFile(root, "/etc/hosts")).toEqual({ error: "/etc/hosts is not a file of the repository" });
    expect(repoFile(root, "run.sh")).toEqual({ error: "run.sh would run, not open: refused" });
    expect(repoFile(root, "tool")).toEqual({ error: "tool would run, not open: refused" });
  });
});
