/**
 * The number of an activity's first column, dragged, carries the whole activity with its
 * steps, as Shift and ← or → do from its card (T524): past the activity it is let go on,
 * by the side it came from; never into its middle, nor among the steps of none.
 */
import { describe, expect, test } from "bun:test";
import { columnMove } from "../../src/domain/activity-moves.ts";
import { layoutBoard, stepDrop } from "../../src/domain/layout/index.ts";
import { table } from "../support.ts";

/** Column 1 is none's; A1 owns 2-3, A2 owns 4-5, A3 owns 6. */
const MAP = `
board new "Carte" --format story-map --id carte
add step "Avant" --col 1
add activity "Chercher" --col 2
add step "Taper" --col 2
add step "Filtrer" --col 3
add activity "Acheter" --col 4
add step "Payer" --col 4
add step "Livrer" --col 5
add activity "Suivre" --col 6
`;
const board = table(MAP).board();
const middle = (col: number) => {
  const band = layoutBoard(board).bands.find((b) => b.kind === "step" && b.id === String(col));
  if (!band) throw new Error(`no step ${col}`);
  return band.x + band.w / 2;
};

describe("an activity's first column dragged by its number (T524)", () => {
  test("the line stands past the whole activity it is let go on", () => {
    expect(stepDrop(board, middle(4), 2)).toBe(5);
    expect(stepDrop(board, middle(5), 2)).toBe(5);
    expect(stepDrop(board, middle(3), 4)).toBe(2);
  });

  test("on its own columns, or among the steps of none, nowhere", () => {
    expect(stepDrop(board, middle(3), 2)).toBeUndefined();
    expect(stepDrop(board, middle(1), 2)).toBeUndefined();
  });

  test("let go, every column of the activity moves, in one command", () => {
    expect(columnMove(board, 2, 5)).toEqual({
      kind: "move-column",
      board: "carte",
      from: 2,
      count: 2,
      to: 4,
    });
    expect(columnMove(board, 4, 2)).toEqual({
      kind: "move-column",
      board: "carte",
      from: 4,
      count: 2,
      to: 2,
    });
  });

  test("a step of an activity still moves alone", () => {
    expect(columnMove(board, 3, 5)).toEqual({ kind: "move-column", board: "carte", from: 3, to: 5 });
  });
});
