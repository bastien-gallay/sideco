/**
 * A filter of several labels (S120, T702): of one key, any of them; of several keys, one of each;
 * none at all keeps every card. Case does not count, as for a label anywhere.
 */
import { describe, expect, test } from "bun:test";
import { byKey, keptBy } from "../../src/domain/labels.ts";

const card = (...labels: string[]) => ({ labels });
const kept = (el: { labels?: string[] }, filter: string[]) => keptBy(el, byKey(filter));

describe("a filter of several labels", () => {
  test("no label keeps every card, one without labels too", () => {
    expect(kept(card(), [])).toBe(true);
    expect(kept({}, [])).toBe(true);
  });
  test("of one key, any of them", () => {
    const filter = ["type:bug", "type:feature"];
    expect(kept(card("type:bug"), filter)).toBe(true);
    expect(kept(card("type:feature"), filter)).toBe(true);
    expect(kept(card("type:chore"), filter)).toBe(false);
  });
  test("of several keys, one of each", () => {
    const filter = ["type:bug", "type:feature", "assignee:bastien"];
    expect(kept(card("type:bug", "assignee:bastien"), filter)).toBe(true);
    expect(kept(card("type:feature", "assignee:bastien"), filter)).toBe(true);
    expect(kept(card("type:bug"), filter)).toBe(false);
    expect(kept(card("assignee:bastien"), filter)).toBe(false);
  });
  test("grouped by key in the order first pressed", () => {
    expect(byKey(["type:bug", "assignee:bastien", "type:feature"])).toEqual([
      ["type:bug", "type:feature"],
      ["assignee:bastien"],
    ]);
  });
  test("a label without a key is a key of its own, and case does not count", () => {
    expect(kept(card("Urgent", "type:bug"), ["urgent", "TYPE:BUG"])).toBe(true);
    expect(kept(card("urgent"), ["urgent", "type:bug"])).toBe(false);
  });
});
