/**
 * An activity of a story map folded by its reader (T416): its columns close into one
 * narrow band, its name upright, and its cards are not laid; the fold is the reader's
 * view, so what the board exports, without one, keeps them all.
 */
import { describe, expect, test } from "bun:test";
import { exportBoard } from "../../src/domain/export/index.ts";
import { layoutBoard, locate } from "../../src/domain/layout/index.ts";
import { CARD_W } from "../../src/domain/layout/scene.ts";
import { COL_W, FOLD_W, HEADER_W, stepColumns } from "../../src/domain/layout/step-columns.ts";
import { table } from "../support.ts";

/** Column 1 is none's; A1 owns 2-3, A2 owns 4-5, A3 owns 6. */
const MAP = `
board new "Carte" --format story-map --id carte
add step "Avant" --col 1
add activity "Chercher" --col 2
add step "Taper" --col 2
add step "Filtrer" --col 3
add activity "Acheter" --col 4
add step "Payer" --col 4
add step "Livrer" --col 5
add activity "Suivre" --col 6
`;
const board = () => table(MAP).board();
const folded = (...ids: string[]) => ({ folded: new Set(ids) });

describe("the steps of a timeline, some folded (T416)", () => {
  const steps = stepColumns([{ from: 2, to: 3 }]);
  test("a folded run is one narrow column, the first of it; the others take no room", () => {
    expect([steps.x(2), steps.w(2), steps.w(3)]).toEqual([HEADER_W + COL_W, FOLD_W, 0]);
    expect(steps.x(4)).toBe(HEADER_W + COL_W + FOLD_W);
    expect(steps.width(6)).toBe(HEADER_W + 4 * COL_W + FOLD_W);
  });
  test("a point in the folded band is in its first column; the edge after it goes after the run", () => {
    expect(steps.at(HEADER_W + COL_W + 10)).toBe(2);
    expect(steps.at(HEADER_W + COL_W + FOLD_W + 10)).toBe(4);
    expect(steps.edge(HEADER_W + COL_W + FOLD_W - 2)).toBe(4);
    expect(steps.edge(HEADER_W + COL_W + 2)).toBe(2);
  });
  test("with nothing folded, every step is as wide", () => {
    const all = stepColumns();
    expect([all.x(3), all.w(3), all.at(HEADER_W + 2 * COL_W + 1), all.edge(HEADER_W + COL_W - 3)]).toEqual([
      HEADER_W + 2 * COL_W,
      COL_W,
      3,
      2,
    ]);
  });
});

describe("an activity folded by its reader (T416)", () => {
  test("its cards are not laid, the ones after it close up, and a band says its name and how many it keeps", () => {
    const open = layoutBoard(board(), "en", folded());
    const shut = layoutBoard(board(), "en", folded("A1"));
    const ids = shut.cards.map((c) => c.id);
    expect(ids).not.toContain("A1");
    expect(ids).not.toContain("J2");
    expect(ids).toContain("J1");
    const payer = shut.cards.find((c) => c.id === "J4");
    expect(payer?.x).toBe(HEADER_W + COL_W + FOLD_W + (COL_W - CARD_W) / 2);
    expect(shut.width).toBe(open.width - 2 * COL_W + FOLD_W);
    const band = shut.bands.find((b) => b.kind === "activity" && b.id === "A1");
    expect(band).toMatchObject({ folded: true, label: "Chercher", count: 3, x: HEADER_W + COL_W, w: FOLD_W });
    expect(shut.bands.filter((b) => b.kind === "step").map((b) => b.id)).toEqual(["1", "4", "5", "6", "7"]);
  });

  test("an open activity offers its fold; on paper, none does", () => {
    const band = (seen?: { folded: Set<string> }) =>
      layoutBoard(board(), "en", seen).bands.find((b) => b.kind === "activity" && b.id === "A2");
    expect(band(folded())).toMatchObject({ folded: false });
    expect(band()?.folded).toBeUndefined();
  });

  test("nothing is let go in a folded activity; the columns after it are where they are drawn", () => {
    const seen = folded("A1");
    const row = layoutBoard(board(), "en", seen).bands.find((b) => b.kind === "row" && b.id === "step");
    if (!row) throw new Error("no row of steps");
    const y = row.y + row.h / 2;
    expect(locate(board(), HEADER_W + COL_W + 10, y, undefined, seen)).toEqual({ kind: "none" });
    expect(locate(board(), HEADER_W + COL_W + FOLD_W + 10, y, undefined, seen)).toMatchObject({
      kind: "cell",
      col: 4,
    });
  });

  test("the fold is the reader's: an export, which has none, keeps every card", () => {
    const svg = exportBoard(board(), "svg", { exportedAt: "2026-12-03T10:00:00.000Z" });
    expect(svg).toContain("Taper");
    expect(svg).toContain("Filtrer");
  });
});
