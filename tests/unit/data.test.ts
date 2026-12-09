import { expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dataText, moveData, relink } from "../../src/cli/data.ts";
import { idOf, register, workspaces } from "../../src/server/start.ts";

test("sideco data lists each project kept at home, its weight, and a folder that is gone", () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "sideco-data-")));
  expect(dataText(home)).toBe(`no project keeps its boards in ${home}`);
  const here = realpathSync(mkdtempSync(join(tmpdir(), "sideco-here-")));
  writeFileSync(join(register(here, home), "boards.jsonl"), "x".repeat(2000));
  register("/nowhere/gone", home);
  const lines = dataText(home).split("\n");
  expect(lines[0]).toBe(home);
  expect(lines[1]).toMatch(/^ {2}sideco-here-\w+-[0-9a-f]{6} +2 KB {2}.+$/);
  expect(lines[1]).toEndWith(here);
  expect(lines[2]).toMatch(/^ {2}gone-[0-9a-f]{6} +0 KB {2}\/nowhere\/gone {2}\(folder gone\)$/);
  rmSync(home, { recursive: true, force: true });
});

const folder = (prefix: string): string => realpathSync(mkdtempSync(join(tmpdir(), prefix)));

test("--relink gives a project whose folder is gone its new path, boards kept (T322)", () => {
  const home = folder("sideco-data-");
  const moved = folder("sideco-moved-");
  writeFileSync(join(register("/nowhere/shop", home), "boards.jsonl"), "{}\n");
  const id = workspaces(home)["/nowhere/shop"] ?? "";
  expect(relink(id, moved, home)).toBe(`${id} now belongs to ${moved}`);
  expect(workspaces(home)).toEqual({ [moved]: id });
  expect(readFileSync(join(home, id, "boards.jsonl"), "utf8")).toBe("{}\n");
  rmSync(home, { recursive: true, force: true });
});

test("--relink takes the place of an empty id the new path was given meanwhile, never of boards (T322)", () => {
  const home = folder("sideco-data-");
  const moved = folder("sideco-moved-");
  register("/nowhere/shop", home);
  const id = workspaces(home)["/nowhere/shop"] ?? "";
  const meanwhile = idOf(moved, home);
  expect(relink(id, moved, home)).toBe(`${id} now belongs to ${moved}`);
  expect(workspaces(home)).toEqual({ [moved]: id });
  expect(existsSync(join(home, meanwhile))).toBe(false);
  register("/nowhere/blog", home);
  const blog = workspaces(home)["/nowhere/blog"] ?? "";
  writeFileSync(join(home, id, "boards.jsonl"), "{}\n");
  expect(() => relink(blog, moved, home)).toThrow(`${moved} already keeps its boards under ${id}`);
  rmSync(home, { recursive: true, force: true });
});

test("--relink refuses an id no project has, a folder still there, a path that is not one (T322)", () => {
  const home = folder("sideco-data-");
  const here = folder("sideco-here-");
  register(here, home);
  const id = workspaces(home)[here] ?? "";
  expect(() => relink("nobody-000000", here, home)).toThrow("no project has the id nobody-000000");
  expect(() => relink(id, here, home)).toThrow(`${here} is still there`);
  register("/nowhere/gone", home);
  const gone = workspaces(home)["/nowhere/gone"] ?? "";
  expect(() => relink(gone, "/nowhere/else", home)).toThrow("/nowhere/else is no folder");
  rmSync(home, { recursive: true, force: true });
});

test("--move takes the boards of a project out of its .sideco/ to the home, and back (T322)", () => {
  const home = folder("sideco-data-");
  const root = folder("sideco-here-");
  mkdirSync(join(root, ".sideco"));
  writeFileSync(join(root, ".sideco", "boards.jsonl"), "{}\n");
  writeFileSync(join(root, ".sideco", ".gitignore"), "sessions.jsonl\n");
  writeFileSync(join(root, ".sideco", "server.json"), "{}\n");
  const id = idOf(root, home);
  expect(moveData(root, home)).toBe(`boards of ${root} moved to ${join(home, id)}`);
  expect(existsSync(join(root, ".sideco"))).toBe(false);
  expect(readdirSync(join(home, id))).toEqual(["boards.jsonl"]);
  expect(moveData(root, home)).toBe(`boards of ${root} moved to ${join(root, ".sideco")}`);
  expect(readdirSync(join(root, ".sideco")).sort()).toEqual([".gitignore", "boards.jsonl"]);
  expect(existsSync(join(home, `${id}`, "boards.jsonl"))).toBe(false);
  rmSync(home, { recursive: true, force: true });
});

test("--move refuses a project with no boards yet, and a folder whose .sideco/ is the home itself (T322)", () => {
  const home = folder("sideco-data-");
  const root = folder("sideco-here-");
  expect(() => moveData(root, home)).toThrow(`${root} has no boards to move`);
  expect(() => moveData(root, join(root, ".sideco"))).toThrow(
    `${join(root, ".sideco")} is the home of Sideco itself`,
  );
  rmSync(home, { recursive: true, force: true });
});

test("--move refuses the home reached through a link, or not made yet (T573)", () => {
  const base = folder("sideco-here-");
  const linked = `${base}-link`;
  symlinkSync(base, linked);
  expect(() => moveData(base, join(linked, ".sideco"))).toThrow("is the home of Sideco itself");
  expect(() => moveData(join(linked, "p"), join(base, "p", ".sideco"))).toThrow(
    "is the home of Sideco itself",
  );
  rmSync(linked);
  rmSync(base, { recursive: true, force: true });
});
