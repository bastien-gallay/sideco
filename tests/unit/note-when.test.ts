import { describe, expect, test } from "bun:test";
import { noteWhen } from "../../src/web/note-when.ts";

const NOW = new Date(2026, 11, 2, 18, 0);
// The words around the day and the time come from the runtime's ICU: the test holds what each one shows.

describe("a note says when it was written", () => {
  test("written today: the time alone", () => {
    expect(noteWhen(new Date(2026, 11, 2, 9, 5).toISOString(), "fr", NOW)).toBe("09:05");
  });

  test("written another day: the day, then the time", () => {
    const at = new Date(2026, 10, 25, 14, 30).toISOString();
    expect(noteWhen(at, "fr", NOW)).toMatch(/^25 nov\.\D+14:30$/);
    expect(noteWhen(at, "en", NOW)).toMatch(/^Nov 25\D+02:30 PM$/);
  });

  test("written another year: the year too", () => {
    expect(noteWhen(new Date(2025, 0, 3, 8, 0).toISOString(), "fr", NOW)).toMatch(/^3 janv\. 2025\D+08:00$/);
  });

  test("no date to read: nothing said", () => {
    expect(noteWhen("", "fr", NOW)).toBe("");
    expect(noteWhen("pas une date", "fr", NOW)).toBe("");
  });
});
