/**
 * Every card a commit cites since the last tag has its entry in the CHANGELOG's [Unreleased] (T626, D68): a card
 * folded into another's entry is cited there, as T602 beside T605, and no list of exceptions is kept apart.
 */
import { describe, expect, test } from "bun:test";
import { cardIds, uncovered, unreleased } from "../../scripts/changelog-coverage";

const CHANGELOG = `# Changelog

## [Unreleased]

### Added

- A coffee shop to start from (T605, T602, S473).

### Fixed

- A card comes whole into sight (T619).

## [0.5.0] - 2026-12-09

- An older entry (T617).
`;

describe("the cards a text cites", () => {
  test("are its tasks and stories, by their whole id", () => {
    expect([...cardIds("Lead a ↳ to its story (T613, S473), a note N810, a decision D68")]).toEqual([
      "T613",
      "S473",
    ]);
  });

  test("leave out what only looks like one, inside a longer word", () => {
    expect([...cardIds("SHA256SUMS, CT1, a T at the end, T12b")]).toEqual([]);
  });
});

describe("the [Unreleased] section", () => {
  test("stops at the next version", () => {
    const section = unreleased(CHANGELOG);
    expect(section).toContain("T619");
    expect(section).not.toContain("T617");
  });

  test("is empty in a changelog without one", () => {
    expect(unreleased("# Changelog\n\n## [0.5.0]\n\n- T1\n")).toBe("");
  });
});

describe("the cards left without an entry", () => {
  test("are those a commit cites and [Unreleased] does not, each once, in order", () => {
    const subjects = [
      "Say U on the row of O (T613, CI)",
      "Write the coffee shop as a batch (T602, S473)",
      "Mark cards done in the coffee shop (T617)",
      "Tidy: the hook of T613 (T613, tidy)",
      "A card in sight under Firefox (T619)",
      "Fix the release workflow (T99)",
    ];
    expect(uncovered(subjects, CHANGELOG)).toEqual(["T99", "T613", "T617"]);
  });

  test("are none when every commit's card has its entry", () => {
    expect(uncovered(["The coffee shop (T605)", "Release 0.6.0"], CHANGELOG)).toEqual([]);
  });
});
