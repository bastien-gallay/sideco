/** The board picker says how many open notes wait on each board (T515), the board's own counted with its cards'. */
import { expect, test } from "bun:test";
import { pickerLabel } from "../../src/web/picker-label.ts";

test("a board with open notes says how many after its title; one with none, its title alone", () => {
  expect(pickerLabel("Backlog", 3, "fr")).toBe("Backlog · 3 notes ouvertes");
  expect(pickerLabel("Backlog", 1, "fr")).toBe("Backlog · 1 note ouverte");
  expect(pickerLabel("Backlog", 2, "en")).toBe("Backlog · 2 open notes");
  expect(pickerLabel("Backlog", 0, "en")).toBe("Backlog");
});
