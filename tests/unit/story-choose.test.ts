/**
 * Choosing every story of an activity or of a lane on a story map (T400): the
 * column's choice (C then A) is the activity's, the lane's has a key of its own.
 */
import { describe, expect, test } from "bun:test";
import { storiesOfActivity, storiesOfLane } from "../../src/domain/story-gestures.ts";
import { table } from "../support.ts";

const MAP = `
board new "Carte" --format story-map --id carte
slice add "Lot 1"
add activity "Chercher" --col 1
add step "Taper" --col 1
add step "Filtrer" --col 2
add activity "Acheter" --col 3
add step "Payer" --col 3
add story "Par nom" --col 1 --lane lane-1
add story "Par prix" --col 2
add story "Carte" --col 3 --lane lane-1
`;

const board = () => table(MAP).board("carte");
const card = (id: string) => {
  const el = board().elements.find((e) => e.id === id);
  if (!el) throw new Error(id);
  return el;
};

describe("the stories an activity holds", () => {
  test("from any card in its columns: the stories under its steps, every lane", () => {
    // S1 "Par nom" and S3 "Carte" in Lot 1, S2 "Par prix" to sort.
    expect(storiesOfActivity(board(), card("A1"))).toEqual(["S1", "S2"]);
    expect(storiesOfActivity(board(), card("S2"))).toEqual(["S1", "S2"]);
    expect(storiesOfActivity(board(), card("A2"))).toEqual(["S3"]);
  });
});

describe("the stories a lane holds", () => {
  test("from one of them: every story of its lane, across the steps", () => {
    expect(storiesOfLane(board(), card("S2"))).toEqual(["S2"]);
    expect(storiesOfLane(board(), card("S1"))).toEqual(["S1", "S3"]);
    expect(storiesOfLane(board(), card("A1"))).toEqual([]);
  });
});
