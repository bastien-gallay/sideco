/**
 * A version of a story map in focus (S503, T655): the other versions fold, To sort among them, and so does every
 * activity that holds no story of it. What stays open is what the version holds.
 */
import { describe, expect, test } from "bun:test";
import { exportBoard } from "../../src/domain/export/index.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { bandMarkup } from "../../src/domain/render/svg.ts";
import { focusFolds } from "../../src/domain/version-focus.ts";
import { table } from "../support.ts";

/** Lot 1 holds a story under Chercher; Lot 2 one under Payer; To sort one under Livrer. */
const MAP = `
board new "Carte" --format story-map --id carte
slice add "Lot 1"
slice add "Lot 2"
add activity "Chercher" --col 1
add activity "Payer" --col 2
add activity "Livrer" --col 3
add story "Par nom" --col 1 --lane lane-1
add story "Par carte" --col 2 --lane lane-2
add story "Plus tard" --col 3
`;

describe("a version in focus (S503)", () => {
  test("folds the other versions, To sort among them, and the activities with no story of it", () => {
    const board = table(MAP).board();
    expect(focusFolds(board, "lane-1").sort()).toEqual(["A2", "A3", "lane-2", "to-sort"].sort());
    expect(focusFolds(board, "to-sort").sort()).toEqual(["A1", "A2", "lane-1", "lane-2"].sort());
  });

  test("an activity a story of the version sits in any of its steps stays open", () => {
    const board = table(
      `${MAP}\nadd step "Livrer vite" --col 4\nadd story "Express" --col 4 --lane lane-1`,
    ).board();
    expect(focusFolds(board, "lane-1")).not.toContain("A3");
  });

  test("a version no story is in folds every activity", () => {
    const board = table(`${MAP}\nslice add "Lot 3"`).board();
    expect(focusFolds(board, "lane-3")).toEqual(expect.arrayContaining(["A1", "A2", "A3"]));
  });

  test("the page draws its button under an open version's name, pressed for the one in focus; paper has none", () => {
    const board = table(MAP).board();
    const scene = layoutBoard(board, "en", { folded: new Set(["lane-2"]), focus: "lane-1" });
    const slice = (id: string) => {
      const band = scene.bands.find((b) => b.kind === "slice" && b.id === id);
      if (!band) throw new Error(`no band ${id}`);
      return band;
    };
    const open = bandMarkup(slice("lane-1"));
    expect(open).toContain('data-version-focus="lane-1"');
    expect(open).toContain('aria-pressed="true"');
    // Folded, the whole strip opens it: no button there.
    expect(bandMarkup(slice("lane-2"))).not.toContain("data-version-focus");
    expect(exportBoard(board, "svg", { exportedAt: "2026-12-10T10:00:00.000Z" })).not.toContain("lane-focus");
  });
});
