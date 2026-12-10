/** Where a version of a story map dragged by its name lands (S501, T679): before the version the pointer is above. */
import { expect, test } from "bun:test";
import type { Band } from "../../src/domain/layout/index.ts";
import { sliceDrop } from "../../src/domain/layout/slice-drop.ts";

const band = (id: string, y: number): Band => ({ kind: "slice", id, label: id, x: 0, y, w: 400, h: 100 });
const BANDS = [band("lane-1", 100), band("lane-2", 200), band("lane-3", 300), band("to-sort", 400)];

test("dropped over the top half of a version, it goes before it, the line on that version's top", () => {
  expect(sliceDrop(BANDS, 210, "lane-3")).toEqual({ before: "lane-2", y: 200 });
  expect(sliceDrop(BANDS, 90, "lane-2")).toEqual({ before: "lane-1", y: 100 });
});

test("where it already stands, nothing to do", () => {
  expect(sliceDrop(BANDS, 260, "lane-2")).toBeUndefined();
  expect(sliceDrop(BANDS, 210, "lane-2")).toBeUndefined();
});

test("dropped under To sort, it goes just above it: To sort stays last, as lane move has it (T664)", () => {
  expect(sliceDrop(BANDS, 480, "lane-1")).toEqual({ before: "to-sort", y: 400 });
  expect(sliceDrop(BANDS, 480, "lane-3")).toBeUndefined();
});

test("To sort is not carried, nor a band that is no version", () => {
  expect(sliceDrop(BANDS, 150, "to-sort")).toBeUndefined();
  expect(sliceDrop([...BANDS, { ...band("x", 0), kind: "row" }], 150, "x")).toBeUndefined();
});
