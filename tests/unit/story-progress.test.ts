/**
 * How far a story map has come (T523): each lane, and each activity, says how
 * many of its stories are still open out of all it holds, in Bastien's words,
 * « 3 ouvertes / 8 ». Only stories count: activities and steps are no work.
 */
import { describe, expect, test } from "bun:test";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { bandMarkup } from "../../src/domain/render/svg.ts";
import { table } from "../support.ts";

const MAP = `
board new "Carte" --format story-map --id carte
add activity "Acheter" --col 1
add step "Chercher" --col 1
add story "Recherche simple" --col 1
add story "Filtres" --col 2
add activity "Payer" --col 3
add story "Carte bancaire" --col 3
lane add "Lot 1"
move S1 --lane lane-1
move S2 --lane lane-1
move S3 --lane lane-1
add story "Virement" --col 3
done S1
`;

describe("open stories out of all, on a story map (T523)", () => {
  test("each lane says it on the line under its name, in the reader's language", () => {
    const scene = layoutBoard(table(MAP).board(), "fr");
    const lanes = scene.bands.filter((b) => b.kind === "slice");
    expect(lanes.map((b) => [b.id, b.tally])).toEqual([
      ["lane-1", "2 ouvertes / 3"],
      ["to-sort", "1 ouverte / 1"],
    ]);
    const lot = lanes[0];
    if (!lot) throw new Error("no lane");
    expect(bandMarkup(lot)).toContain('<text class="slice-tally"');
    expect(bandMarkup(lot)).toContain("2 ouvertes / 3");
    expect(layoutBoard(table(MAP).board(), "en").bands.find((b) => b.id === "lane-1")?.tally).toBe(
      "2 open / 3",
    );
  });

  test("each activity says it for the stories under its columns, steps and itself left out", () => {
    const scene = layoutBoard(table(MAP).board(), "fr");
    const activities = scene.bands.filter((b) => b.kind === "activity");
    expect(activities.map((b) => [b.label, b.tally])).toEqual([
      ["Acheter", "1 ouverte / 2"],
      ["Payer", "2 ouvertes / 2"],
    ]);
    const buy = activities[0];
    if (!buy) throw new Error("no activity");
    expect(bandMarkup(buy)).toContain("1 ouverte / 2");
  });

  test("a story map with no story yet says nothing", () => {
    const empty = table('board new "Carte" --format story-map --id carte\nadd activity "Acheter" --col 1');
    expect(layoutBoard(empty.board(), "fr").bands.every((b) => b.tally === undefined)).toBe(true);
  });
});
