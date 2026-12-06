/**
 * A step dragged by its heading onto a folded activity goes into it, last of its steps,
 * from either side (T525): the reader reorders a story map without opening each activity.
 */
import { describe, expect, test } from "bun:test";
import { activitySpans } from "../../src/domain/activities.ts";
import { layoutBoard, stepDrop } from "../../src/domain/layout/index.ts";
import { table } from "../support.ts";

/** Column 1 is none's; Chercher owns 2-3, Acheter 4-5, Suivre 6-7. */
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
add step "Noter" --col 7
`;

describe("a step dropped on a folded activity (T525)", () => {
  const board = table(MAP).board();
  const seen = { folded: new Set(["A2"]) };
  const band = layoutBoard(board, "fr", seen).bands.find((b) => b.kind === "activity" && b.id === "A2");
  const on = (band?.x ?? 0) + (band?.w ?? 0) / 2;

  test("from the left, it goes last of the activity", () => {
    expect(stepDrop(board, on, 1, seen)).toBe(5);
    expect(stepDrop(board, on, 3, seen)).toBe(5);
  });

  test("from the right, it goes last of the activity too, not before it", () => {
    expect(stepDrop(board, on, 7, seen)).toBe(6);
  });

  test("the activity then owns it", () => {
    const moved = table(`${MAP}\nmove-col 7 6`).board();
    expect(activitySpans(moved).find((s) => s.id === "A2")).toMatchObject({ from: 4, to: 6 });
  });

  test("a column that starts an activity is the activity's own: it stays before or after the fold", () => {
    expect(stepDrop(board, on, 6, seen)).toBe(4);
  });
});
