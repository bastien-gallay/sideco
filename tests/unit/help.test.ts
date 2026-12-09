import { describe, expect, test } from "bun:test";
import { HELP } from "../../src/cli/help.ts";

describe("sideco help", () => {
  test("insert-col has a line of its own, saying what it does (T638)", () => {
    expect(HELP).toMatch(/^ {2}sideco insert-col N +\S.*column/m);
  });

  test("move says it takes several ids to a column or a step (T638)", () => {
    expect(HELP).toMatch(/^ {2}sideco move ID\.\.\. --col N \| --lane L/m);
  });
});
