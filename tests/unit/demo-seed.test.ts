/**
 * The seed of the public demo (T499, S457): a batch the reset replays on an empty
 * space. It shows each workshop the demo opens with, a C4 with a frame among them,
 * and notes that guide the visitor through each board.
 */
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { framesOf } from "../../src/domain/parent.ts";
import { table } from "../support.ts";

const SEED = readFileSync(join(import.meta.dir, "..", "..", "demo", "seed.sideco"), "utf8");
const { boards } = table(SEED).ws;

test("the seed replays on an empty space, one board per workshop shown", () => {
  expect(boards.map((b) => b.format).sort()).toEqual([
    "c4-container",
    "event-storming",
    "kanban",
    "story-map",
  ]);
});

test("every board of the seed holds an open note that guides the visitor, on a card or on the board", () => {
  for (const board of boards) {
    const open = board.notes.filter((n) => !n.thread && !n.resolved);
    expect(open.length).toBeGreaterThan(0);
  }
});

test("the C4 board of the seed draws a system round its containers", () => {
  const c4 = boards.find((b) => b.format === "c4-container");
  if (!c4) throw new Error("no C4 board");
  const [frame, cards] = [...framesOf(c4)][0] ?? [];
  expect(frame?.type).toBe("system");
  expect(cards?.length).toBeGreaterThan(1);
});

test("the story map of the seed says what ships first: its stories in more than one lane", () => {
  const map = boards.find((b) => b.format === "story-map");
  const lanes = new Set(map?.elements.filter((e) => e.type === "story").map((e) => e.lane));
  expect(lanes.size).toBeGreaterThan(1);
});
