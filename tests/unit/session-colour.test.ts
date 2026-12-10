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

  test("tells sessions apart by their names, each always the same colour", () => {
    // Pinned: a hash of anything but the whole name would move them.
    expect(LABEL_COLOURS.indexOf(sessionColours("eng-ui"))).toBe(0);
    expect(LABEL_COLOURS.indexOf(sessionColours("eng-core"))).toBe(1);
    expect(LABEL_COLOURS.indexOf(sessionColours("sideco-hq"))).toBe(4);
  });
});
