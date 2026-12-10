/**
 * A retro's piles through the json file (T668): each in its order, its top on top, whatever ids the import
 * gives; a pile the file says oddly is left out, and the board still comes in.
 */
import { describe, expect, test } from "bun:test";
import { describeBoard } from "../../src/domain/digest.ts";
import { fromModel, toModel } from "../../src/domain/export/model.ts";
import { Table, table } from "../support.ts";

const RETRO = `board new "Rétro" --format retro --id r
add point "Un" --lane went-well
add point "Deux" --lane went-well
add point "Trois" --lane went-well
add action "Faire" --lane try`;

/** The file's board brought into `into`, a project that may already hold its ids, as board `copy`. */
function imported(model: unknown, into = new Table()): Table {
  for (const command of fromModel(JSON.parse(JSON.stringify(model)), "copy", into.ws)) into.do(command);
  return into;
}

const piles = (t: Table, board = "copy"): string[] =>
  describeBoard(t.ws.boards.find((b) => b.id === board) ?? t.board())
    .split("\n")
    .filter((line) => /\((?:on top of|under) /.test(line));

describe("a retro's piles through the json file (T668)", () => {
  test("a pile topped twice comes back in its order", () => {
    const original = table(`${RETRO}\ngather Q1 Q2 Q3\ntop Q3\ntop Q2`);
    expect(piles(imported(toModel(original.board())))).toEqual(piles(original, "r"));
    expect(piles(original, "r")[0]).toContain('Q1 point "Un" (under Q2)');
  });

  test("a project that already holds the ids gives the pile new ones, its top still on top", () => {
    const original = table(`${RETRO}\ngather Q1 Q2\ntop Q2`);
    const into = table(
      'board new "Autre" --format retro --id autre\nadd point "A" --lane keep\nadd point "B" --lane keep',
    );
    const copy = imported(toModel(original.board()), into);
    const lines = piles(copy);
    expect(lines).toHaveLength(2);
    expect(lines.find((line) => line.includes('"Deux"'))).toMatch(/\(on top of Q\d+\)/);
    expect(lines.some((line) => line.includes("Q1 ") || line.includes("Q2 "))).toBe(false);
  });

  test("a file with no pile, an older one, gives the cards loose", () => {
    const model = toModel(table(`${RETRO}\ngather Q1 Q2`).board());
    for (const e of model.elements) delete e.pile;
    expect(piles(imported(model))).toEqual([]);
  });

  test("a pile said oddly is left out, never a reason to refuse the file", () => {
    const model = toModel(table(RETRO).board());
    const [q1, q2, q3, t1] = model.elements;
    if (!q1 || !q2 || !q3 || !t1) throw new Error("four cards");
    q1.pile = ["Q1", "Q9"]; // a card the file does not hold: alone, no pile
    q2.pile = ["Q3", "Q2"]; // said on a card that is not its top
    t1.pile = ["T1", "Q3"]; // an action does not gather
    const copy = imported(model);
    expect(copy.ws.boards.find((b) => b.id === "copy")?.elements).toHaveLength(4);
    expect(piles(copy)).toEqual([]);
  });
});
