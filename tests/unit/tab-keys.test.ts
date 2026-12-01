import { describe, expect, test } from "bun:test";
import { tabOfKey } from "../../src/web/tab-keys.ts";

describe("the right panel's tab a key asks for (T338)", () => {
  test("1 to 5 in the order of the tabs, on the row of digits or the keypad", () => {
    const digits = ["1", "2", "3", "4", "5"].map((n) => tabOfKey({ code: `Digit${n}`, key: n }));
    expect(digits).toEqual(["session", "notes", "history", "notices", "detail"]);
    expect(tabOfKey({ code: "Numpad3", key: "3" })).toBe("history");
  });

  test("by where the key stands, not what it writes: & on a French keyboard is 1", () => {
    expect(tabOfKey({ code: "Digit1", key: "&" })).toBe("session");
  });

  test("the keypad with Num Lock off is arrows and End, not tabs", () => {
    expect(tabOfKey({ code: "Numpad4", key: "ArrowLeft" })).toBeUndefined();
    expect(tabOfKey({ code: "Numpad1", key: "End" })).toBeUndefined();
  });

  test("no tab for another digit or another key", () => {
    expect(tabOfKey({ code: "Digit6", key: "6" })).toBeUndefined();
    expect(tabOfKey({ code: "Digit0", key: "0" })).toBeUndefined();
    expect(tabOfKey({ code: "KeyA", key: "a" })).toBeUndefined();
  });
});
