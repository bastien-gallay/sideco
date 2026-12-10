/** Where a card added by a double click goes (T677): in its cell, and on a story map in its version, at its place. */
import { expect, test } from "bun:test";
import { placeOn } from "../../src/web/add-place.ts";

test("a cell of a version gives the story its version and its place there", () => {
  expect(placeOn({ kind: "cell", col: 3, type: "story", lane: "lane-2", before: "S4" }, "activity")).toEqual({
    type: "story",
    col: 3,
    lane: "lane-2",
    before: "S4",
  });
});

test("a cell of no version, or the end of a lane: as before", () => {
  expect(placeOn({ kind: "cell", col: 1, type: "event" }, undefined)).toEqual({ type: "event", col: 1 });
  expect(placeOn({ kind: "slot", lane: "doing" }, "task")).toEqual({ type: "task", lane: "doing" });
  expect(placeOn({ kind: "slot", lane: "doing" }, undefined)).toBeUndefined();
  expect(placeOn({ kind: "none" }, "task")).toBeUndefined();
  // To sort is no version: the story goes there as the command line writes it.
  expect(placeOn({ kind: "cell", col: 2, type: "story", lane: "to-sort" }, undefined)).toEqual({
    type: "story",
    col: 2,
  });
});
