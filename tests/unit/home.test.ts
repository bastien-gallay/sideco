import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { findRoot, initRoot } from "../../src/cli/client.ts";
import { companionNote, dataDir, homeDir, serverNote, workspaces } from "../../src/server/start.ts";

let dir: string;
let home: string;
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "sideco-home-")));
  home = process.env.SIDECO_HOME ?? "";
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("the boards of every project live under SIDECO_HOME, else ~/.sideco", () => {
  expect(homeDir({ SIDECO_HOME: "/x/y" })).toBe("/x/y");
  expect(homeDir({})).toBe(join(homedir(), ".sideco"));
  expect(home).not.toBe("");
});

test("a new project keeps its boards out of its folder, under an id of its own", () => {
  const root = initRoot(join(dir, "shop"));
  expect(existsSync(join(root, ".sideco"))).toBe(false);
  const id = workspaces()[root];
  expect(id).toMatch(/^shop-[0-9a-f]{6}$/);
  expect(dataDir(root)).toBe(join(home, id ?? ""));
  expect(existsSync(dataDir(root))).toBe(true);
});

test("a project opened again keeps its id; two projects never share one", () => {
  const first = initRoot(join(dir, "a"));
  const id = workspaces()[first];
  expect(initRoot(first)).toBe(first);
  expect(workspaces()[first]).toBe(id);
  const second = initRoot(join(dir, "b"));
  expect(workspaces()[second]).not.toBe(id);
});

test("a project that already has a .sideco folder keeps its boards there", () => {
  const root = join(dir, "kept");
  mkdirSync(join(root, ".sideco"), { recursive: true });
  expect(initRoot(root)).toBe(root);
  expect(dataDir(root)).toBe(join(root, ".sideco"));
  expect(workspaces()[root]).toBeUndefined();
});

test("the folder that holds SIDECO_HOME is a project like any other, its boards under its id (T324)", () => {
  const saved = process.env.SIDECO_HOME;
  process.env.SIDECO_HOME = join(dir, ".sideco");
  try {
    const root = initRoot(dir);
    const id = workspaces()[root];
    expect(id).toMatch(/^sideco-home-/);
    expect(dataDir(root)).toBe(join(dir, ".sideco", id ?? ""));
    expect(serverNote(root)).not.toBe(companionNote());
    expect(existsSync(join(dir, ".sideco", ".gitignore"))).toBe(false);
  } finally {
    process.env.SIDECO_HOME = saved;
  }
});

test("findRoot finds a project kept under SIDECO_HOME from any folder inside it", () => {
  const root = initRoot(join(dir, "deep"));
  mkdirSync(join(root, "src", "x"), { recursive: true });
  expect(findRoot(join(root, "src", "x"))).toBe(root);
  expect(findRoot(dir)).toBeUndefined();
});

test("a folder under the one that holds SIDECO_HOME is no project until it is made one (T573)", () => {
  const saved = process.env.SIDECO_HOME;
  process.env.SIDECO_HOME = join(dir, ".sideco");
  mkdirSync(process.env.SIDECO_HOME);
  const work = join(dir, "dev", "work");
  mkdirSync(work, { recursive: true });
  try {
    expect(findRoot(work)).toBeUndefined();
    expect(initRoot(work)).toBe(work);
    expect(existsSync(join(dir, ".sideco", ".gitignore"))).toBe(false);
  } finally {
    process.env.SIDECO_HOME = saved;
  }
});

test("with SIDECO_HOME moved, ~/.sideco is still nobody's boards, through a link too (T573)", () => {
  mkdirSync(join(dir, ".sideco"));
  mkdirSync(join(dir, "dev", "work"), { recursive: true });
  const linked = join(dir, "linked");
  symlinkSync(dir, linked);
  const work = join(linked, "dev", "work");
  const script = `import { findRoot } from ${JSON.stringify(join(import.meta.dir, "../../src/cli/client.ts"))};
console.log(findRoot(process.argv[1]) ?? "none");`;
  const run = Bun.spawnSync([process.execPath, "-e", script, work], {
    env: { ...process.env, HOME: linked, SIDECO_HOME: join(dir, "elsewhere") },
  });
  expect(run.stdout.toString().trim()).toBe("none");
});

test("the folder that holds the home has no boards until it is made a project: dataDir refuses it (T573)", () => {
  const atHome = join(dir, ".sideco");
  mkdirSync(atHome);
  expect(() => dataDir(dir, atHome)).toThrow(`${dir} holds the home of Sideco`);
  expect(() => dataDir(join(dir, "linked-not-yet"), join(dir, "linked-not-yet", ".sideco"))).toThrow(
    "holds the home",
  );
});
