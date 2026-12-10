/**
 * A step put on a link of a flow from the page (S526, T684): where its "+" stands
 * on the link, and what its name sends, an add `between` the link's two ends.
 */
import { describe, expect, test } from "bun:test";
import { insertSpot } from "../../src/domain/layout/connector-labels.ts";
import { addedAt } from "../../src/web/view.ts";

describe("the page puts a step on a link of a flow (T684)", () => {
  test('its "+" stands in the middle of the link, or beside the link\'s name, never on it', () => {
    // The middle, to a sampling step of the path.
    const middle = insertSpot("M 0 0 L 200 0");
    expect(middle?.y).toBe(0);
    expect(Math.abs((middle?.x ?? 0) - 100)).toBeLessThanOrEqual(8);
    const spot = insertSpot("M 0 0 L 200 0", { x: 80, y: -8, w: 40, h: 16 });
    expect(spot?.y).toBe(0);
    expect(spot && (spot.x < 80 - 12 || spot.x > 120 + 12)).toBe(true);
    expect(insertSpot("")).toBeUndefined();
    // Never against an end, where the card drawn over the link would hide it.
    const short = insertSpot("M 0 0 L 40 0", { x: 12, y: -8, w: 16, h: 16 });
    expect(short && short.x >= 12 && short.x <= 28).toBe(true);
  });

  test("its name adds the card between the link's ends, and nothing else says where", () => {
    expect(addedAt("f", "action", "Vérifier", { between: { src: "F1", dst: "F2" } }, "F3")).toEqual({
      board: "f",
      type: "action",
      label: "Vérifier",
      between: { src: "F1", dst: "F2" },
    });
    // Elsewhere, a card added on a graph still goes from the card chosen.
    expect(addedAt("f", "action", "Vérifier", { col: 2 }, "F3")).toMatchObject({ from: "F3", col: 2 });
  });
});
