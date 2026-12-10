/**
 * A version of a story map in focus (S503, T655): the other versions fold, To sort among them, and so does every
 * activity that holds no story of it. What stays open is what the version holds.
 */
import { describe, expect, test } from "bun:test";
import { focusFolds } from "../../src/domain/version-focus.ts";
import { table } from "../support.ts";

/** Lot 1 holds a story under Chercher; Lot 2 one under Payer; To sort one under Livrer. */
const MAP = `
board new "Carte" --format story-map --id carte
slice add "Lot 1"
slice add "Lot 2"
add activity "Chercher" --col 1
add activity "Payer" --col 2
add activity "Livrer" --col 3
add story "Par nom" --col 1 --lane lane-1
add story "Par carte" --col 2 --lane lane-2
add story "Plus tard" --col 3
`;

describe("a version in focus (S503)", () => {
  test("folds the other versions, To sort among them, and the activities with no story of it", () => {
    const board = table(MAP).board();
    expect(focusFolds(board, "lane-1").sort()).toEqual(["A2", "A3", "lane-2", "to-sort"].sort());
    expect(focusFolds(board, "to-sort").sort()).toEqual(["A1", "A2", "lane-1", "lane-2"].sort());
  });

  test("an activity a story of the version sits in any of its steps stays open", () => {
    const board = table(
      `${MAP}\nadd step "Livrer vite" --col 4\nadd story "Express" --col 4 --lane lane-1`,
    ).board();
    expect(focusFolds(board, "lane-1")).not.toContain("A3");
  });

  test("a version no story is in folds every activity", () => {
    const board = table(`${MAP}\nslice add "Lot 3"`).board();
    expect(focusFolds(board, "lane-3")).toEqual(expect.arrayContaining(["A1", "A2", "A3"]));
  });
});
