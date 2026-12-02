import { describe, expect, test } from "bun:test";
import { digitOfKey, LETTERED, letterOfTab, TABS, tabOfLetter } from "../../src/web/tab-keys.ts";

describe("the right panel's tab P and a letter ask for (T338, T353)", () => {
  test("the tabs stand Detail, Notes, History, Session, and the box after P tells them so (T348, T356)", () => {
    expect(TABS).toEqual(["detail", "notes", "history", "session"]);
    expect(LETTERED).toEqual(TABS);
  });

  test("a letter a tab, in either case", () => {
    const tabs = ["d", "n", "h", "s"].map(tabOfLetter);
    expect(tabs).toEqual(["detail", "notes", "history", "session"]);
    expect(tabOfLetter("H")).toBe("history");
  });

  test("each tab says its letter, as its title and the sheet write it", () => {
    expect(letterOfTab("history")).toBe("H");
    expect(letterOfTab("detail")).toBe("D");
  });

  test("no tab for another letter or a digit", () => {
    expect(tabOfLetter("x")).toBeUndefined();
    // Notifications live in History now (T356): A opens nothing after P.
    expect(tabOfLetter("a")).toBeUndefined();
    expect(tabOfLetter("1")).toBeUndefined();
  });
});

describe("the digit of a key, for G and a column (T339)", () => {
  test("by where the key stands, not what it writes: & on a French keyboard is 1", () => {
    expect(digitOfKey({ code: "Digit1", key: "&" })).toBe(1);
    expect(digitOfKey({ code: "Numpad3", key: "3" })).toBe(3);
  });

  test("the keypad with Num Lock off is arrows and End, not digits", () => {
    expect(digitOfKey({ code: "Numpad4", key: "ArrowLeft" })).toBeUndefined();
    expect(digitOfKey({ code: "Digit0", key: "0" })).toBeUndefined();
  });
});
