import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { benchArgs, benchJournal, writeBenchJournal } from "../../scripts/bench/journal.ts";
import { replay } from "../../src/domain/workspace.ts";
import { real } from "../../src/server/home.ts";
import { Hub } from "../../src/server/hub.ts";
import { JOURNAL_FILES, openJournal } from "../../src/server/journal.ts";
import { dataDir } from "../../src/server/start.ts";

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "sideco-bench-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

const bytes = (dir: string): string =>
  JOURNAL_FILES.map((file) => readFileSync(join(dir, file), "utf8")).join("");

describe("a synthetic journal for the bench (T590)", () => {
  test("holds exactly the events asked for, in order", () => {
    const events = benchJournal({ events: 3_000, seed: 1 });
    expect(events).toHaveLength(3_000);
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
  });

  test("is the same file for the same seed, another for another seed", () => {
    const first = writeBenchJournal(join(home, "a"), { events: 2_000, seed: 7 });
    const again = writeBenchJournal(join(home, "b"), { events: 2_000, seed: 7 });
    const other = writeBenchJournal(join(home, "c"), { events: 2_000, seed: 8 });
    expect(bytes(again.dir)).toBe(bytes(first.dir));
    expect(bytes(other.dir)).not.toBe(bytes(first.dir));
  });

  test("looks like a real project: mostly session trace, cards, links, notes and moves on several boards", () => {
    const events = benchJournal({ events: 10_000, seed: 1 });
    const kinds = new Set<string>(events.map((e) => e.event));
    for (const kind of [
      "ElementAdded",
      "ElementMoved",
      "EdgeAdded",
      "NoteAdded",
      "ToolStarted",
      "PromptSubmitted",
    ])
      expect(kinds).toContain(kind);
    const ws = replay(events);
    expect(ws.boards.length).toBeGreaterThanOrEqual(4);
    for (const board of ws.boards) expect(board.elements.length).toBeGreaterThan(0);
    expect(new Set(ws.boards.map((b) => b.format)).size).toBeGreaterThanOrEqual(3);
    const trace = events.filter((e) => !("board" in e)).length / events.length;
    expect(trace).toBeGreaterThan(0.8);
    expect(trace).toBeLessThan(0.95);
  });

  test("is written under the test home, and a companion opens it", () => {
    const { root, dir } = writeBenchJournal(home, { events: 2_000, seed: 1 });
    expect(dir.startsWith(home)).toBe(true);
    expect(root.startsWith(home)).toBe(true);
    const hub = new Hub(openJournal(dir));
    expect(hub.workspace.seq).toBe(2_000);
    expect(hub.workspace.boards.length).toBeGreaterThan(0);
  });

  test("is found from its real path, as a companion started in it looks it up", () => {
    const linked = join(home, "linked");
    symlinkSync(mkdtempSync(join(home, "target-")), linked);
    const { root, dir } = writeBenchJournal(linked, { events: 100, seed: 1 });
    expect(real(dataDir(real(root), linked))).toBe(real(dir));
  });

  test("written twice, holds the second journal alone", () => {
    writeBenchJournal(home, { events: 2_000, seed: 1 });
    const { dir } = writeBenchJournal(home, { events: 1_000, seed: 1 });
    expect(new Hub(openJournal(dir)).workspace.seq).toBe(1_000);
  });

  test("refuses the user's own home, and any folder in it", () => {
    expect(() => writeBenchJournal(join(homedir(), ".sideco"), { events: 10, seed: 1 })).toThrow(/test home/);
    const inside = join(homedir(), ".sideco", "bench-never-made");
    expect(() => writeBenchJournal(inside, { events: 10, seed: 1 })).toThrow(/test home/);
    expect(existsSync(inside)).toBe(false);
  });

  test("keeps a relative home by its full path, as a companion started in the project reads it", () => {
    const before = process.cwd();
    process.chdir(home);
    try {
      const written = writeBenchJournal("relative-home", { events: 100, seed: 1 });
      expect(written.home).toBe(join(home, "relative-home"));
      expect(dataDir(written.root, written.home)).toBe(written.dir);
    } finally {
      process.chdir(before);
    }
  });

  test("refuses to rewrite a journal a companion holds", () => {
    const { dir } = writeBenchJournal(home, { events: 100, seed: 1 });
    writeFileSync(join(dir, "server.json"), JSON.stringify({ pid: process.ppid }));
    expect(() => writeBenchJournal(home, { events: 100, seed: 1 })).toThrow(/sideco stop/);
  });

  test("reads --events and --seed, and refuses what it does not know", () => {
    expect(benchArgs([])).toEqual({ events: 100_000, seed: 1 });
    expect(benchArgs(["--events", "500", "--seed", "3"])).toEqual({ events: 500, seed: 3 });
    expect(() => benchArgs(["--events=500"])).toThrow(/--events=500/);
    expect(() => benchArgs(["--events", "0"])).toThrow(/whole number/);
  });
});
