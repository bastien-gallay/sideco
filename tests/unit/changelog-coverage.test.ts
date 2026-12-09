/**
 * Every card a commit cites since the last tag has its entry in the CHANGELOG's [Unreleased] (T626, D68): a card
 * folded into another's entry is cited there, as T602 beside T605, and no list of exceptions is kept apart.
 */
import { describe, expect, test } from "bun:test";
import { cardIds, entriesSince, uncovered } from "../../scripts/changelog-coverage";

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

describe("the entries written since a version", () => {
  test("are everything above its heading", () => {
    const entries = entriesSince(CHANGELOG, "0.5.0");
    expect(entries).toContain("T619");
    expect(entries).not.toContain("T617");
  });

  test("hold a version a release prepares, [Unreleased] emptied above it", () => {
    const prepared = CHANGELOG.replace("## [Unreleased]\n", "## [Unreleased]\n\n## [0.6.0] - 2026-12-09\n");
    expect(cardIds(entriesSince(prepared, "0.5.0"))).toEqual(new Set(["T605", "T602", "S473", "T619"]));
  });

  test("are [Unreleased] alone for a version without a heading", () => {
    expect(cardIds(entriesSince(CHANGELOG, "0.4.0"))).toEqual(new Set(["T605", "T602", "S473", "T619"]));
    expect(entriesSince("# Changelog\n\n## [0.5.0]\n\n- T1\n", "0.4.0")).toBe("");
  });
});

describe("the cards left without an entry", () => {
  const entries = entriesSince(CHANGELOG, "0.5.0");

  test("are those a commit cites and the entries do not, each once, in order", () => {
    const log = `Say U on the row of O (T613, CI)
Write the coffee shop as a batch (T602, S473)
Mark cards done in the coffee shop (T617)
Tidy: the hook of T613 (T613, tidy)
A card in sight under Firefox (T619)
Fix the release workflow (T99)`;
    expect(uncovered(log, entries)).toEqual(["T99", "T613", "T617"]);
  });

  test("are none when every commit's card has its entry", () => {
    expect(uncovered("The coffee shop (T605)\nRelease 0.6.0", entries)).toEqual([]);
  });
});
