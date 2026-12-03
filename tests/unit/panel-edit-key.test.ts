/** E in the panel of a card writes its detail, as on the card (T405). */
import { expect, test } from "bun:test";
import { editsDetail } from "../../src/web/panel-keys.ts";

const key = (
  key: string,
  more: Partial<{
    metaKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    isComposing: boolean;
    field: boolean;
  }> = {},
) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  isComposing: false,
  field: false,
  ...more,
});

test("E, small or capital, writes the detail from the panel", () => {
  expect(editsDetail(key("e"))).toBe(true);
  expect(editsDetail(key("E"))).toBe(true);
});

test("not in a field of the panel, with a chord, while composing, or for another key", () => {
  expect(editsDetail(key("e", { field: true }))).toBe(false);
  expect(editsDetail(key("e", { metaKey: true }))).toBe(false);
  expect(editsDetail(key("e", { ctrlKey: true }))).toBe(false);
  expect(editsDetail(key("e", { altKey: true }))).toBe(false);
  expect(editsDetail(key("e", { isComposing: true }))).toBe(false);
  expect(editsDetail(key("i"))).toBe(false);
});
