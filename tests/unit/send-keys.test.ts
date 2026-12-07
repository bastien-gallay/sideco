/** The key that sends to Claude, written on its button as the reader's keyboard writes it (T526). */
import { expect, test } from "bun:test";
import { sendKeys } from "../../src/web/key-notation.ts";

test("⌘↵ on a Mac, Ctrl + Enter elsewhere", () => {
  expect(sendKeys(true)).toBe("⌘↵");
  expect(sendKeys(false)).toBe("Ctrl + Enter");
});
