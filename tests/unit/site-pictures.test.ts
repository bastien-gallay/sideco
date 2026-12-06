/**
 * The window sideco.dev's pictures cut on a board (T506): from the board's corner,
 * at most the site's stage, and never through a card.
 */
import { expect, test } from "bun:test";
import { STAGE, windowOn } from "../../scripts/site-pictures.ts";

const board = { x: 10, y: 50, width: 2000, height: 2000 };
const card = (x: number, y: number) => ({ x, y, width: 150, height: 50 });

test("a board smaller than the stage gives a picture of its cards and their margin", () => {
  expect(windowOn([card(40, 80), card(240, 80)], board, 20)).toEqual({
    x: 10,
    y: 50,
    width: 400,
    height: 100,
  });
});

test("a board larger than the stage is cut at the furthest line no card crosses, just before the next card", () => {
  const cards = [card(40, 80), card(400, 80), card(700, 80), card(40, 400), card(40, 520)];
  const cut = windowOn(cards, board, 20);
  expect(cut).toEqual({ x: 10, y: 50, width: 689, height: 420 });
  expect(cut.width).toBeLessThanOrEqual(STAGE.width);
  expect(cut.height).toBeLessThanOrEqual(STAGE.height);
});

test("a card of another row that runs past the cut ends the window before it", () => {
  const cards = [
    card(40, 20),
    { x: 600, y: 20, width: 150, height: 50 },
    { x: 500, y: 100, width: 200, height: 50 },
  ];
  const cut = windowOn(cards, { ...board, y: 0 }, 28);
  const crossed = cards.filter((c) => c.x < cut.x + cut.width && cut.x + cut.width < c.x + c.width);
  expect(crossed).toEqual([]);
});
