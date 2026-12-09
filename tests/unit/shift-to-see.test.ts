import { expect, test } from "bun:test";
import { shiftToSee } from "../../src/web/board-scroll.ts";

test("a card in sight is not scrolled to (T619)", () => {
  expect(shiftToSee(100, 260, 24, 700)).toBe(0);
});

test("a card past the far edge comes in by as much as it passes it, the margin kept", () => {
  expect(shiftToSee(900, 1060, 240, 916)).toBe(144);
});

test("a card before the near edge comes back to it", () => {
  expect(shiftToSee(-50, 110, 240, 916)).toBe(-290);
});

test("a card longer than the room keeps its start in sight", () => {
  expect(shiftToSee(300, 1300, 240, 916)).toBe(60);
});

test("a card centred goes to the middle of the room", () => {
  expect(shiftToSee(900, 1060, 240, 916, true)).toBe(402);
});
