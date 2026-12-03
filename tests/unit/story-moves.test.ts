/** A story carried from one lane to another, by the pointer or by the keys (T363). */
import { describe, expect, test } from "bun:test";
import { layoutBoard, locate } from "../../src/domain/layout/index.ts";
import { cellDrop, storyKeyMove } from "../../src/domain/story-moves.ts";
import { findElement } from "../../src/domain/workspace.ts";
import { type Table, table } from "../support.ts";

const MAP = `
board new "Carte" --format story-map --id carte
add activity "Acheter" --col 1
add story "Recherche" --col 1
add story "Paiement" --col 1
lane add "Décembre"
move S2 --lane lane-1
add story "Avis" --col 1 --lane lane-1
`;

const story = (t: Table, id: string) => {
  const found = findElement(t.board(), id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};

describe("a story let go in another band (T363)", () => {
  test("the cell under the pointer says its lane", () => {
    const t = table(MAP);
    const band = layoutBoard(t.board()).bands.find((b) => b.kind === "slice" && b.id === "to-sort");
    if (!band) throw new Error("no band");
    const cell = locate(t.board(), 200, band.y + band.h - 4);
    expect(cell).toMatchObject({ kind: "cell", col: 1, type: "story", lane: "to-sort" });
  });

  test("let go in another lane, it moves there, before the card it was let go above", () => {
    const t = table(MAP);
    expect(
      cellDrop(t.board(), story(t, "S1"), {
        col: 1,
        lane: "lane-1",
        before: "S3",
      }),
    ).toEqual({
      kind: "move",
      board: "carte",
      id: "S1",
      col: 1,
      lane: "lane-1",
      before: "S3",
    });
  });

  test("let go where it already is, nothing is sent", () => {
    const t = table(MAP);
    expect(cellDrop(t.board(), story(t, "S1"), { col: 1, lane: "to-sort" })).toBeUndefined();
  });
});

describe("Shift and ↑ or ↓ on a story of a map in lanes (T363)", () => {
  test("within its lane it moves among the stories of its band alone", () => {
    const t = table(MAP);
    expect(storyKeyMove(t.board(), story(t, "S3"), "up")).toEqual({
      kind: "move",
      board: "carte",
      id: "S3",
      col: 1,
      before: "S2",
    });
  });

  test("past the foot of its band it goes to the top of the lane under it", () => {
    const t = table(MAP);
    expect(storyKeyMove(t.board(), story(t, "S3"), "down")).toEqual({
      kind: "move",
      board: "carte",
      id: "S3",
      col: 1,
      lane: "to-sort",
      before: "S1",
    });
  });

  test("past the top of its band it goes to the foot of the lane above; at the ends, nowhere", () => {
    const t = table(MAP);
    expect(storyKeyMove(t.board(), story(t, "S1"), "up")).toEqual({
      kind: "move",
      board: "carte",
      id: "S1",
      col: 1,
      lane: "lane-1",
    });
    expect(storyKeyMove(t.board(), story(t, "S2"), "up")).toBeUndefined();
    expect(storyKeyMove(t.board(), story(t, "S1"), "down")).toBeUndefined();
  });

  test("the move lands where it said", () => {
    const t = table(MAP);
    const command = storyKeyMove(t.board(), story(t, "S3"), "down");
    if (!command) throw new Error("no move");
    t.do(command);
    expect(story(t, "S3").lane).toBe("to-sort");
    const cell = t
      .board()
      .elements.filter((e) => e.type === "story" && (e.lane === "to-sort" || e.lane === ""))
      .map((e) => e.id);
    expect(cell).toEqual(["S3", "S1"]);
  });
});
