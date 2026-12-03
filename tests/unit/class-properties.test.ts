/**
 * A class shows all its properties, one per line, under its name (T410): its
 * detail is a list, not a description to flatten into one sentence.
 */
import { describe, expect, test } from "bun:test";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { cardMarkup } from "../../src/domain/render/svg.ts";
import { table } from "../support.ts";

const props = (n: number): string => Array.from({ length: n }, (_, i) => `prop${i + 1}: string`).join("\\n");
const classWith = (detail: string) =>
  table(`board new "M" --format class-diagram --id m\nadd class "Board"\ndetail CL1 "${detail}"`).board();
const cardOf = (detail: string) => {
  const card = layoutBoard(classWith(detail)).cards[0];
  if (!card) throw new Error("no card");
  return card;
};

describe("a class's properties", () => {
  test("show one per line, in their order, the empty lines left out", () => {
    const card = cardOf("id: string\\n\\nelements: Element[]\\n  title: string  ");
    expect(card.blurb).toEqual(["id: string", "elements: Element[]", "title: string"]);
    expect(card.listed).toBe(true);
  });

  test("a line too long for the card is cut with …, never wrapped onto the next", () => {
    const long = `description: ${"x".repeat(80)}`;
    const [line] = cardOf(long).blurb ?? [];
    expect(line?.endsWith("…")).toBe(true);
    expect(cardOf(long).blurb).toHaveLength(1);
  });

  test("past the lines a card holds, the last says how many more", () => {
    const blurb = cardOf(props(12)).blurb ?? [];
    expect(blurb).toHaveLength(8);
    expect(blurb.slice(0, 7)).toEqual([
      "prop1: string",
      "prop2: string",
      "prop3: string",
      "prop4: string",
      "prop5: string",
      "prop6: string",
      "prop7: string",
    ]);
    expect(blurb[7]).toBe("… +5");
  });

  test("make the card taller, line by line", () => {
    expect(cardOf(props(4)).h).toBeGreaterThan(cardOf(props(1)).h);
  });

  test("are drawn from the left, under a rule that parts them from the name", () => {
    const svg = cardMarkup(cardOf("id: string\\nname: string"));
    expect(svg).toContain('class="card-blurb is-list"');
    expect(svg).toContain('class="card-rule"');
    expect(svg).toMatch(/<tspan x="1\d" y="[\d.]+">id: string<\/tspan>/);
  });
});

test("a C4 description is still one sentence, centred", () => {
  const board = table(
    'board new "C" --format c4-context --id c\nadd system "Boutique"\ndetail Y1 "Catalogue\\npanier"',
  ).board();
  const card = layoutBoard(board).cards[0];
  expect(card?.blurb).toEqual(["Catalogue panier"]);
  expect(card?.listed).toBeUndefined();
});
