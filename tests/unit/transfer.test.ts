import { describe, expect, test } from "bun:test";
import { findBoard } from "../../src/domain/workspace.ts";
import { table } from "../support.ts";

const TWO = `
board new "Archive" --format kanban --id archive
board new "Sprint" --format kanban --id sprint
add task "Écrire" --lane done --detail "Livré."
add task "Relire" --lane done
add task "Publier"
label T1 type:bug
link T1 T2 "suite"
link T3 T1
`;

const on = (t: ReturnType<typeof table>, board: string) => {
  const b = findBoard(t.ws, board);
  if (!b) throw new Error(`no board ${board}`);
  return b;
};

describe("move --to-board", () => {
  test("the cards go to the other board under their ids, whole, with the links between them", () => {
    const t = table(TWO);
    t.script("move T1 T2 --to-board archive", "agent", "sprint");
    expect(on(t, "sprint").elements.map((e) => e.id)).toEqual(["T3"]);
    expect(on(t, "sprint").edges).toEqual([]);
    const archive = on(t, "archive");
    expect(archive.elements.map((e) => [e.id, e.label, e.lane, e.detail, e.labels])).toEqual([
      ["T1", "Écrire", "done", "Livré.", ["type:bug"]],
      ["T2", "Relire", "done", undefined, undefined],
    ]);
    expect(archive.edges.map((e) => [e.src, e.dst, e.label])).toEqual([["T1", "T2", "suite"]]);
  });

  test("their ids are still never given again", () => {
    const t = table(TWO);
    t.script("move T1 --to-board archive", "agent", "sprint");
    expect(() => t.script('add task "x" --id T1', "agent", "sprint")).toThrow("T1 was already used");
    expect(t.do({ kind: "add", board: "sprint", type: "task", label: "Suite" })).toBe("T4");
  });

  test("a lane the other board lacks gives way to --lane, or to the kind's home there", () => {
    const t = table(`${TWO}lane add "Revue" --before done\nmove T3 --lane lane-1`);
    t.script("move T3 --to-board archive", "agent", "sprint");
    expect(on(t, "archive").elements.map((e) => [e.id, e.lane])).toEqual([["T3", "todo"]]);
    t.script("move T1 --to-board archive --lane doing", "agent", "sprint");
    expect(on(t, "archive").elements.find((e) => e.id === "T1")?.lane).toBe("doing");
  });

  test("refused: the same board, a board that is not there, a kind the other board has not, a card not there", () => {
    const t = table(`${TWO}board new "Rétro" --format retro --id retro`);
    expect(() => t.script("move T1 --to-board sprint", "agent", "sprint")).toThrow("already on");
    expect(() => t.script("move T1 --to-board nulle", "agent", "sprint")).toThrow("nulle");
    expect(() => t.script("move T1 --to-board retro", "agent", "sprint")).toThrow('no "task"');
    expect(() => t.script("move T9 --to-board archive", "agent", "sprint")).toThrow("T9");
    expect(on(t, "sprint").elements).toHaveLength(3);
  });

  test("undone on the board that took them, then on the one they left, they come back home", () => {
    const t = table(TWO);
    t.script("move T1 T2 --to-board archive", "agent", "sprint");
    expect(() => t.script("undo", "agent", "sprint")).toThrow('is on "archive" now: undo there first');
    t.script("undo", "agent", "archive");
    expect(on(t, "archive").elements).toEqual([]);
    t.script("undo", "agent", "sprint");
    expect(on(t, "sprint").elements.map((e) => e.id)).toEqual(["T1", "T2", "T3"]);
    expect(on(t, "sprint").edges.map((e) => [e.src, e.dst])).toEqual([
      ["T1", "T2"],
      ["T3", "T1"],
    ]);
  });
});

describe("move --to-board, with the notes on the cards (T368)", () => {
  const NOTED = `${TWO}
note "À relire" --on T1
reply N1 "Vu"
note "Plus tard" --on T3
note "Le sprint"
`;
  const notes = (t: ReturnType<typeof table>, board: string) => on(t, board).notes.map((n) => n.id);

  test("a card's threads go with it, replies and all, and come back when it is undone; the others stay", () => {
    const t = table(NOTED);
    t.script("move T1 --to-board archive", "agent", "sprint");
    expect(notes(t, "archive")).toEqual(["N1", "N2"]);
    expect(notes(t, "sprint")).toEqual(["N3", "N4"]);
    t.script("undo", "agent", "archive");
    t.script("undo", "agent", "sprint");
    expect(notes(t, "archive")).toEqual([]);
    expect(notes(t, "sprint").toSorted()).toEqual(["N1", "N2", "N3", "N4"]);
  });
});

describe("move --to-board, on a timeline (T367)", () => {
  test("each card keeps its column", () => {
    const t = table(`
board new "Archive" --format story-map --id archive
board new "Carte" --format story-map --id carte
add story "Chercher" --col 1
add story "Payer" --col 3
add story "Livrer" --col 3
`);
    t.script("move S1 S2 S3 --to-board archive", "agent", "carte");
    expect(on(t, "archive").elements.map((e) => [e.id, e.col])).toEqual([
      ["S1", 1],
      ["S2", 3],
      ["S3", 3],
    ]);
  });
});
