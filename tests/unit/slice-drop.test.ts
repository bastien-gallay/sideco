/** Where a version of a story map dragged by its name lands (S501, T679): before the version the pointer is above. */
import { expect, test } from "bun:test";
import { type Band, sliceDrop } from "../../src/domain/layout/index.ts";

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

test("To sort put first by the command line: under every version is the end, not To sort (T679)", () => {
  const moved = [band("to-sort", 100), band("lane-1", 200), band("lane-2", 300)];
  expect(sliceDrop(moved, 380, "lane-1")).toEqual({ y: 400 });
});

test("To sort removed: under every version is the end (T679)", () => {
  const none = [band("lane-1", 100), band("lane-2", 200), band("lane-3", 300)];
  expect(sliceDrop(none, 380, "lane-1")).toEqual({ y: 400 });
  expect(sliceDrop(none, 380, "lane-3")).toBeUndefined();
});
