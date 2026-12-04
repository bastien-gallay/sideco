/**
 * The cards of a retro that say the same, drawn as one pile (T458, S455): the oldest on top, keeping its count,
 * a sheet behind it for each of the others, three at most; the others are not laid one by one in its lane.
 */
import { expect, test } from "bun:test";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { pilesOpenFor, shownAs } from "../../src/domain/layout/piles.ts";
import { cardMarkup } from "../../src/domain/render/svg.ts";
import { table } from "../support.ts";

const RETRO = `board new "Rétro" --format retro --id retro
add point "Trop de réunions" --lane went-badly
add point "Réunions trop longues" --lane went-badly
add point "Bonne entraide" --lane went-badly
add point "Réunions sans ordre du jour" --lane went-badly
add point "Réunions, encore" --lane went-well`;

test("a group is one pile in its lane: the oldest on top with its count, a sheet behind for each other", () => {
  const t = table(`${RETRO}\ngather Q1 Q2 Q4`);
  const cards = layoutBoard(t.board()).cards;
  expect(cards.map((c) => c.id).sort()).toEqual(["Q1", "Q3", "Q5"]);
  const top = cards.find((c) => c.id === "Q1");
  expect(top?.kin).toBe("+2");
  expect(top?.pile).toBe(2);
  expect(cardMarkup(top as NonNullable<typeof top>).match(/class="card-sheet"/g)?.length).toBe(2);
  // The pile stands taller by its sheets: the next card comes under them.
  const next = cards.find((c) => c.id === "Q3");
  expect(next && top && next.y - (top.y + top.h)).toBe(8 + 10);
});

test("three sheets at most; a card of the group in another lane keeps its place and names the top", () => {
  const t = table(
    `${RETRO}\nadd point "Réunions !" --lane went-badly\nadd point "Réunions ?" --lane went-badly\ngather Q1 Q2 Q4 Q6 Q7 Q5`,
  );
  const cards = layoutBoard(t.board()).cards;
  const top = cards.find((c) => c.id === "Q1");
  expect(top?.pile).toBe(4);
  expect(top && cardMarkup(top).match(/class="card-sheet[^"]*"/g)?.length).toBe(3);
  expect(cards.find((c) => c.id === "Q1")?.kin).toBe("+5");
  expect(cards.find((c) => c.id === "Q5")?.kin).toBe("↳ Q1");
});

test("a card alone wears no sheet", () => {
  const cards = layoutBoard(table(RETRO).board()).cards;
  expect(cards.every((c) => c.pile === undefined)).toBe(true);
});

test("a card under a pile is reached at its top; one in another lane, or alone, at itself", () => {
  const t = table(`${RETRO}\ngather Q1 Q2 Q5`);
  expect(shownAs(t.board(), "Q2")).toBe("Q1");
  expect(shownAs(t.board(), "Q5")).toBe("Q5");
  expect(shownAs(t.board(), "Q3")).toBe("Q3");
});

test("a pile opened by its reader lays every card of it under its top, a little in, without sheets (T459)", () => {
  const t = table(`${RETRO}\ngather Q1 Q2 Q4`);
  const cards = layoutBoard(t.board(), undefined, { opened: new Set(["Q1"]) }).cards;
  const at = (id: string) => cards.find((c) => c.id === id);
  expect(cards.map((c) => c.id).sort()).toEqual(["Q1", "Q2", "Q3", "Q4", "Q5"]);
  expect(at("Q1")?.pile).toBeUndefined();
  expect(at("Q1")?.kin).toBe("+2");
  const [top, second, third] = [at("Q1"), at("Q2"), at("Q4")];
  expect(second && top && second.x - top.x).toBe(16);
  expect(second && top && second.y - (top.y + top.h)).toBe(4);
  expect(third && second && third.y - (second.y + second.h)).toBe(4);
  expect(second?.kin).toBe("↳ Q1");
  // Shut again, it is a pile.
  expect(layoutBoard(t.board()).cards.find((c) => c.id === "Q1")?.pile).toBe(2);
});

test("a pile opens for the card chosen or holding the keyboard, its top or one under it (T459)", () => {
  const t = table(`${RETRO}\ngather Q1 Q2 Q4`);
  expect(pilesOpenFor(t.board(), ["Q2", null, undefined])).toEqual(new Set(["Q1"]));
  expect(pilesOpenFor(t.board(), ["Q1"])).toEqual(new Set(["Q1"]));
  expect(pilesOpenFor(t.board(), ["Q3"])).toEqual(new Set());
});

test("past four cards, a shut pile is drawn short: its last sheet dotted, a token with how many it holds (T461)", () => {
  const more = '\nadd point "Réunions !" --lane went-badly\nadd point "Réunions ?" --lane went-badly';
  const four = layoutBoard(table(`${RETRO}${more}\ngather Q1 Q2 Q4 Q6`).board()).cards.find(
    (c) => c.id === "Q1",
  );
  const five = layoutBoard(table(`${RETRO}${more}\ngather Q1 Q2 Q4 Q6 Q7`).board()).cards.find(
    (c) => c.id === "Q1",
  );
  if (!four || !five) throw new Error("the tops are drawn");
  expect(cardMarkup(four)).not.toContain("card-pile-count");
  expect(cardMarkup(four)).not.toContain("is-more");
  expect(cardMarkup(five).match(/class="card-sheet[^"]*"/g)).toEqual([
    'class="card-sheet is-more"',
    'class="card-sheet"',
    'class="card-sheet"',
  ]);
  expect(cardMarkup(five)).toMatch(
    /<g class="card-pile-count"[^>]*><circle[^>]*\/><text[^>]*>×5<\/text><\/g>/,
  );
  // Open, it shows every card: no token.
  const open = layoutBoard(table(`${RETRO}${more}\ngather Q1 Q2 Q4 Q6 Q7`).board(), undefined, {
    opened: new Set(["Q1"]),
  }).cards.find((c) => c.id === "Q1");
  expect(open && cardMarkup(open)).not.toContain("card-pile-count");
});
