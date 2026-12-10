/**
 * A session's colour (S522, T661, D76): drawn from its name alone, so it is the same at each reload and on each
 * page, and taken from the labels' palette, a light tint with its own dark ink.
 */
import { describe, expect, test } from "bun:test";
import { LABEL_COLOURS, sessionColours } from "../../src/domain/render/labels.ts";

describe("a session's colour (T661)", () => {
  test("is one of the labels' colours, the same for the same name", () => {
    expect(LABEL_COLOURS).toContainEqual(sessionColours("eng-ui"));
    expect(sessionColours("eng-ui")).toEqual(sessionColours("eng-ui"));
  });

  test("tells sessions apart by their names", () => {
    const names = ["eng-ui", "eng-core", "sideco-hq", "sideco-strat", "release"];
    expect(new Set(names.map((name) => sessionColours(name).fill)).size).toBeGreaterThan(1);
  });
});
