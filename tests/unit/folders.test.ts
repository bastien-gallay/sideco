/** The folders of a project's boards (T520). */
import { describe, expect, test } from "bun:test";
import { describeBoards } from "../../src/domain/describe.ts";
import { describeChanges } from "../../src/domain/digest.ts";
import { byFolder, filedWith, foldersOf } from "../../src/domain/folders.ts";
import { KANBAN, table } from "../support.ts";

const BOARDS = [
  { id: "c4-code", folder: "C4" },
  { id: "backlog" },
  { id: "c4-context", folder: "C4" },
  { id: "retro", folder: "Agile" },
  { id: "notes" },
];

describe("folders of boards", () => {
  test("the boards of no folder come first, then each folder by name, each in the project's order", () => {
    expect(byFolder(BOARDS).map((s) => [s.folder, s.boards.map((b) => b.id)])).toEqual([
      ["", ["backlog", "notes"]],
      ["Agile", ["retro"]],
      ["C4", ["c4-code", "c4-context"]],
    ]);
    expect(foldersOf(BOARDS)).toEqual(["Agile", "C4"]);
    expect(foldersOf([{ id: "a" }])).toEqual([]);
  });

  test("an archive goes in its source's folder only while it has none", () => {
    expect(filedWith({ id: "a", folder: "C4" }, { id: "b" })).toEqual([
      { event: "BoardFoldered", board: "b", folder: "C4" },
    ]);
    expect(filedWith({ id: "a", folder: "C4" }, { id: "b", folder: "Old" })).toEqual([]);
    expect(filedWith({ id: "a" }, { id: "b" })).toEqual([]);
    expect(filedWith({ id: "a", folder: "C4" }, undefined)).toEqual([]);
  });

  test("a board filed, then taken out: the folder goes with it, the same again records nothing, Undo files it again", () => {
    const t = table(KANBAN);
    const mark = t.seq;
    t.script('folder "  C4 "', "human");
    expect(t.board().folder).toBe("C4");
    expect(t.events.at(-1)).toMatchObject({ event: "BoardFoldered", folder: "C4" });
    expect(describeBoards(t.ws)).toContain('"Sprint 12"  in "C4"');
    expect(describeChanges(t.events, mark).text).toContain('~ board filed in "C4"');
    const seq = t.seq;
    t.script('folder "C4"');
    expect(t.seq).toBe(seq);
    t.script('folder ""', "human");
    expect(t.board().folder).toBeUndefined();
    t.do({ kind: "undo", board: "sprint" }, "human");
    expect(t.board().folder).toBe("C4");
  });
});
