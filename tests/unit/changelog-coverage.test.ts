/**
 * Every card a commit cites since the last tag has its entry in the CHANGELOG (T626, D68): a card folded into
 * another's entry is cited there, as T602 beside T605, and no list of exceptions is kept apart.
 */
import { describe, expect, test } from "bun:test";
import { cardIds, citedByCommits, uncovered } from "../../scripts/changelog-coverage.ts";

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

describe("the cards a commit cites", () => {
  test("are those between parentheses, where a subject names them", () => {
    expect([
      ...citedByCommits("Upload the binaries to S3 (T700, review)\nTidy: the hook of T613 (S473, tidy)"),
    ]).toEqual(["T700", "S473"]);
  });
});

describe("the cards left without an entry", () => {
  test("are those a commit cites and the changelog does not, each once, in order", () => {
    const log = `Say U on the row of O (T613, CI)
Write the coffee shop as a batch (T602, S473)
Lead a ↳ to its story (T613)
A card in sight under Firefox (T619)
Fix the release workflow (T99)
Mark cards done in the coffee shop (T617)`;
    expect(uncovered(log, CHANGELOG)).toEqual(["T99", "T613"]);
  });

  test("leave out a card a released version holds: its follow-ups are covered", () => {
    expect(uncovered("Mark one more card done (T617, review)", CHANGELOG)).toEqual([]);
  });

  test("are none when every commit's card has its entry", () => {
    expect(uncovered("The coffee shop (T605)\nRelease 0.6.0", CHANGELOG)).toEqual([]);
  });
});
