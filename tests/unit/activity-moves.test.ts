/** An activity of a story map moved with its steps and stories, by its keys or by the pointer (T416). */
import { describe, expect, test } from "bun:test";
import { activityDrop, activityKeyMove, isActivity } from "../../src/domain/activity-moves.ts";
import type { Command } from "../../src/domain/commands.ts";
import { findElement } from "../../src/domain/workspace.ts";
import { type Table, table } from "../support.ts";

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

const card = (t: Table, id: string) => {
  const found = findElement(t.board(), id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};
const move = (from: number, count: number, to: number): Command => ({
  kind: "move-column",
  board: "carte",
  from,
  count,
  to,
});

describe("an activity is moved with its steps (T416)", () => {
  test("only an activity of a story map is", () => {
    const t = table(MAP);
    expect(isActivity(t.board(), card(t, "A1"))).toBe(true);
    expect(isActivity(t.board(), card(t, "J1"))).toBe(false);
  });

  test("Shift and → takes it past the whole next activity; ← before the whole one before", () => {
    const t = table(MAP);
    expect(activityKeyMove(t.board(), card(t, "A1"), "right")).toEqual(move(2, 2, 4));
    expect(activityKeyMove(t.board(), card(t, "A2"), "left")).toEqual(move(4, 2, 2));
    expect(activityKeyMove(t.board(), card(t, "A2"), "right")).toEqual(move(4, 2, 5));
  });

  test("at either end there is nowhere to go: the steps of none stay first", () => {
    const t = table(MAP);
    expect(activityKeyMove(t.board(), card(t, "A1"), "left")).toBeUndefined();
    expect(activityKeyMove(t.board(), card(t, "A3"), "right")).toBeUndefined();
  });

  test("the move lands where it said, steps and stories along", () => {
    const t = table(MAP);
    const command = activityKeyMove(t.board(), card(t, "A1"), "right");
    if (!command) throw new Error("no move");
    t.do(command);
    const at = Object.fromEntries(t.board().elements.map((e) => [e.id, e.col]));
    expect(at).toMatchObject({ J1: 1, A2: 2, J4: 2, J5: 3, A1: 4, J2: 4, J3: 5, A3: 6 });
  });

  test("let go in another activity's columns, it goes before it, or after it, by the side it came from", () => {
    const t = table(MAP);
    expect(activityDrop(t.board(), card(t, "A1"), 5)).toEqual(move(2, 2, 4));
    expect(activityDrop(t.board(), card(t, "A3"), 2)).toEqual(move(6, 1, 2));
    expect(activityDrop(t.board(), card(t, "A2"), 6)).toEqual(move(4, 2, 5));
  });

  test("let go in its own columns, or among the steps of none, it does not move", () => {
    const t = table(MAP);
    expect(activityDrop(t.board(), card(t, "A1"), 3)).toBeUndefined();
    expect(activityDrop(t.board(), card(t, "A2"), 1)).toBeUndefined();
  });
});
