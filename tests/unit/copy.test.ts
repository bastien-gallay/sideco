import { describe, expect, test } from "bun:test";
import { describeCopied, linksLeft } from "../../src/domain/describe.ts";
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
note "À relire" --on T1
`;

const on = (t: ReturnType<typeof table>, board: string) => {
  const b = findBoard(t.ws, board);
  if (!b) throw new Error(`no board ${board}`);
  return b;
};

describe("copy --to-board (T398)", () => {
  test("the copies take new ids, with their detail, their labels and the links between them; the cards stay", () => {
    const t = table(TWO);
    expect(t.do({ kind: "copy", board: "sprint", ids: ["T1", "T2"], to: "archive" })).toBe("T4 T5");
    expect(on(t, "sprint").elements.map((e) => e.id)).toEqual(["T1", "T2", "T3"]);
    expect(on(t, "sprint").edges).toHaveLength(2);
    const archive = on(t, "archive");
    expect(archive.elements.map((e) => [e.id, e.label, e.lane, e.detail, e.labels])).toEqual([
      ["T4", "Écrire", "done", "Livré.", ["type:bug"]],
      ["T5", "Relire", "done", undefined, undefined],
    ]);
    expect(archive.edges.map((e) => [e.src, e.dst, e.label])).toEqual([["T4", "T5", "suite"]]);
  });

  test("a copy is a new card: the notes stay on the card copied, even once it is gone", () => {
    const t = table(TWO);
    t.script("copy T1 --to-board archive", "agent", "sprint");
    expect(on(t, "archive").notes).toEqual([]);
    t.script("rm T1", "agent", "sprint");
    expect(on(t, "archive").notes).toEqual([]);
    expect(on(t, "sprint").notes.map((n) => n.id)).toEqual(["N1"]);
  });

  test("one undo on the board that took them takes every copy back", () => {
    const t = table(TWO);
    t.script("copy T1 T2 --to-board archive", "agent", "sprint");
    t.script("undo", "agent", "archive");
    expect(on(t, "archive").elements).toEqual([]);
    expect(on(t, "sprint").elements).toHaveLength(3);
  });

  test("refused: the same board, a kind the other board has not", () => {
    const t = table(`${TWO}board new "Rétro" --format retro --id retro\n`);
    expect(() => t.script("copy T1 --to-board sprint", "agent", "sprint")).toThrow("already on");
    expect(() => t.script("copy T1 --to-board retro", "agent", "sprint")).toThrow('no "task"');
  });

  test("a kind the other board has not is refused by naming the kinds it takes, their letters with them (S472)", () => {
    const t = table(`${TWO}board new "Rétro" --format retro --id retro\n`);
    expect(() => t.script("copy T1 --to-board retro", "agent", "sprint")).toThrow(
      'Retrospective has no "task": T1 cannot go there; it takes point (Q) and action (T)',
    );
  });

  test("what the terminal is told: each card and its copy, then the links left behind", () => {
    const t = table(TWO);
    const sprint = on(t, "sprint");
    expect(linksLeft(sprint, ["T1", "T2"])).toBe(1);
    expect(describeCopied(["T1", "T2", "T1"], "T4 T5", 1)).toBe(
      "copied T1 → T4, T2 → T5\n1 link to a card not copied was left",
    );
    expect(describeCopied(["T3"], "T6", 2)).toBe("copied T3 → T6\n2 links to cards not copied were left");
    expect(describeCopied(["T3"], "T6", 0)).toBe("copied T3 → T6");
  });
});
