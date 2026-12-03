/** What the page offers and says of a story map's lanes (T363). */
import { describe, expect, test } from "bun:test";
import { layoutBoard, locate } from "../../src/domain/layout/index.ts";
import { describeEvent } from "../../src/web/event-words.ts";
import { offersAt } from "../../src/web/story-lane-offers.ts";
import { placeSaid } from "../../src/web/story-place.ts";
import { type Table, table } from "../support.ts";

const MAP = `
board new "Carte" --format story-map --id carte
add activity "Acheter" --col 1
add story "Recherche" --col 1
add story "Paiement" --col 1
lane add "Décembre"
lane add "Vide"
move S2 --lane lane-1
add story "Avis" --col 1 --lane lane-1
`;

const bandOf = (t: Table, lane: string) => {
  const band = layoutBoard(t.board()).bands.find((b) => b.kind === "slice" && b.id === lane);
  if (!band) throw new Error(`no band ${lane}`);
  return band;
};

const offers = (t: Table, lane: string, locale: "en" | "fr" = "en") =>
  offersAt(t.board(), { kind: "lane-name", lane }, locale, undefined, layoutBoard(t.board(), locale).bands);

describe("the margin of a story map in lanes (T363)", () => {
  test("the name of a lane is a target of its own", () => {
    const t = table(MAP);
    const band = bandOf(t, "lane-1");
    expect(locate(t.board(), 40, band.y + band.h / 2)).toEqual({ kind: "lane-name", lane: "lane-1" });
  });

  test("a lane with stories offers a lane under it, not its removal", () => {
    const t = table(MAP);
    expect(offers(t, "lane-1").map((o) => [o.type, o.before, o.label])).toEqual([
      ["lane", "lane-2", "Add a lane here"],
    ]);
  });

  test("an empty lane offers its removal; To sort offers nothing under it", () => {
    const t = table(MAP);
    expect(offers(t, "lane-2", "fr").map((o) => [o.type, o.before ?? o.lane, o.label])).toEqual([
      ["lane", "to-sort", "Ajouter un couloir ici"],
      ["remove-lane", "lane-2", "Supprimer le couloir Vide"],
    ]);
    expect(offers(t, "to-sort")).toEqual([]);
  });

  test("a map of one lane offers its second under the stories' row, from its margin", () => {
    const t = table(
      'board new "Une" --format story-map --id une\nadd activity "Acheter" --col 1\nadd story "Un" --col 1',
    );
    const bands = layoutBoard(t.board()).bands;
    const row = bands.find((b) => b.kind === "row" && b.id === "story");
    if (!row) throw new Error("no row of stories");
    const target = locate(t.board(), 40, row.y + row.h / 2);
    expect(target).toEqual({ kind: "lane-name", lane: "" });
    expect(offersAt(t.board(), target, "en", undefined, bands).map((o) => [o.type, o.before])).toEqual([
      ["lane", undefined],
    ]);
  });

  test("a story says its step, its lane and its rank in that lane", () => {
    const t = table(MAP);
    expect(placeSaid(t.board(), layoutBoard(t.board()).bands, "S3", "en")).toBe(
      "column 1, lane Décembre, 2 of 2",
    );
    expect(placeSaid(t.board(), layoutBoard(t.board(), "fr").bands, "S1", "fr")).toBe(
      "colonne 1, couloir À trier",
    );
  });

  test("the history says a story map's lanes, a kanban's columns", () => {
    const t = table(MAP).script("lane move lane-2 --before lane-1\nlane rm lane-2", "human");
    const at = (i: number) => t.events.at(i) as never;
    expect(describeEvent(at(-2), "en", t.ws)).toBe("You move the lane lane-2");
    expect(describeEvent(at(-1), "fr", t.ws)).toBe("Tu supprimes le couloir lane-2");
  });
});
