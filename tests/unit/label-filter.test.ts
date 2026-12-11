/**
 * A filter of several labels (S120, T702): of one key, any of them; of several keys, one of each;
 * none at all keeps every card. Case does not count, as for a label anywhere.
 */
import { describe, expect, test } from "bun:test";
import { keptBy } from "../../src/domain/labels.ts";

const card = (...labels: string[]) => ({ labels });

describe("a filter of several labels", () => {
  test("no label keeps every card, one without labels too", () => {
    expect(keptBy(card(), [])).toBe(true);
    expect(keptBy({}, [])).toBe(true);
  });
  test("of one key, any of them", () => {
    const filter = ["type:bug", "type:feature"];
    expect(keptBy(card("type:bug"), filter)).toBe(true);
    expect(keptBy(card("type:feature"), filter)).toBe(true);
    expect(keptBy(card("type:chore"), filter)).toBe(false);
  });
  test("of several keys, one of each", () => {
    const filter = ["type:bug", "type:feature", "assignee:bastien"];
    expect(keptBy(card("type:bug", "assignee:bastien"), filter)).toBe(true);
    expect(keptBy(card("type:feature", "assignee:bastien"), filter)).toBe(true);
    expect(keptBy(card("type:bug"), filter)).toBe(false);
    expect(keptBy(card("assignee:bastien"), filter)).toBe(false);
  });
  test("a label without a key is a key of its own, and case does not count", () => {
    expect(keptBy(card("Urgent", "type:bug"), ["urgent", "TYPE:BUG"])).toBe(true);
    expect(keptBy(card("urgent"), ["urgent", "type:bug"])).toBe(false);
  });
});
