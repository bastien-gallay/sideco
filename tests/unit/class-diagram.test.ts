/**
 * A class diagram at its simplest (T409): one kind of card, the class, its name
 * and its properties, one per line in its detail, linked by Sideco's ordinary
 * links, named freely. Drawn in outline, as the C4s: a family of boxes.
 */
import { describe, expect, test } from "bun:test";
import { FORMATS, findFormat } from "../../src/domain/formats.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { table } from "../support.ts";

const MODEL = `
board new "Modèle" --format class-diagram --id modele
add class "Board"
detail CL1 "id: string"
add class "Element" --from CL1 --edge "contient"
`;

describe("the class workshop", () => {
  test("holds one kind, the class, under CL, laid out by its links", () => {
    const format = findFormat("class-diagram");
    expect(format?.layout).toBe("graph");
    expect(format?.relations).toBe(true);
    expect(format?.types.map((t) => [t.id, t.prefix])).toEqual([["class", "CL"]]);
    const board = table(MODEL).board();
    expect(board.elements.map((e) => e.id)).toEqual(["CL1", "CL2"]);
    expect(board.edges).toMatchObject([{ src: "CL1", dst: "CL2", label: "contient" }]);
  });

  test("says its detail is its properties, one per line", () => {
    const hint = findFormat("class-diagram")?.types[0]?.hint;
    expect(hint?.en).toContain("one property per line");
    expect(hint?.fr).toContain("une propriété par ligne");
  });

  test("draws a class in outline with its properties under its name, and no kind in brackets", () => {
    const card = layoutBoard(table(MODEL).board(), "fr").cards.find((c) => c.id === "CL1");
    expect(card?.tone).toBeDefined();
    expect(card?.kind).toBeUndefined();
    expect(card?.blurb).toEqual(["id: string"]);
  });
});

test("every workshop that draws in outline but this one still says its kind in brackets", () => {
  for (const format of FORMATS.filter((f) => f.look && f.id !== "class-diagram")) {
    const type = format.types[0];
    if (!type) continue;
    const board = table(`board new "B" --format ${format.id} --id b\nadd ${type.id} "Un"`).board();
    expect(layoutBoard(board, "en").cards[0]?.kind).toBe(`[${type.label.en}]`);
  }
  expect(FORMATS.filter((f) => f.look).length).toBeGreaterThanOrEqual(3);
});
