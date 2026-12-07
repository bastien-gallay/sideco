/**
 * The folded guide of each workshop (T530): what it is for, a few steps, and what to ask Claude, written in the
 * format itself, its single source.
 */
import { expect, test } from "bun:test";
import { FORMATS } from "../../src/domain/formats.ts";

test("every workshop has a guide: what it is for, two to four steps, and what to ask Claude", () => {
  for (const format of FORMATS) {
    const { what, how, ask } = format.guide;
    expect(what.length).toBeGreaterThan(20);
    expect(how.length).toBeGreaterThanOrEqual(2);
    expect(how.length).toBeLessThanOrEqual(4);
    for (const step of how) expect(step).toEndWith(".");
    expect(ask.length).toBeGreaterThan(10);
    expect(ask).not.toEndWith(".");
  }
});

test("each guide is its own: no two workshops say the same", () => {
  const whats = FORMATS.map((format) => format.guide.what);
  expect(new Set(whats).size).toBe(FORMATS.length);
});
