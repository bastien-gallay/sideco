/**
 * A lane of a story map folded by its reader (T400): its band closes into a
 * narrow strip, its name and how many stories it keeps, and its stories are not
 * laid; the lanes under it rise. The fold is the reader's view: on paper, none.
 */
import { describe, expect, test } from "bun:test";
import { exportBoard } from "../../src/domain/export/index.ts";
import { layoutBoard, locate } from "../../src/domain/layout/index.ts";
import { FOLDED_LANE_H } from "../../src/domain/layout/timeline-folds.ts";
import { table } from "../support.ts";

/** Lot 1 holds S1 and S3; To sort holds S2. */
const MAP = `
board new "Carte" --format story-map --id carte
slice add "Lot 1"
add activity "Chercher" --col 1
add step "Taper" --col 1
add step "Filtrer" --col 2
add story "Par nom" --col 1 --lane lane-1
add story "Par prix" --col 2
add story "Carte" --col 2 --lane lane-1
`;
const board = () => table(MAP).board();
const folded = (...ids: string[]) => ({ folded: new Set(ids) });
const band = (scene: ReturnType<typeof layoutBoard>, id: string) =>
  scene.bands.find((b) => b.kind === "slice" && b.id === id);

describe("a lane of a story map folded by its reader (T400)", () => {
  test("its stories are not laid, a narrow band keeps its name and its count, the lanes under it rise", () => {
    const open = layoutBoard(board(), "en", folded());
    const shut = layoutBoard(board(), "en", folded("lane-1"));
    const ids = shut.cards.map((c) => c.id);
    expect(ids).not.toContain("S1");
    expect(ids).not.toContain("S3");
    expect(ids).toContain("S2");
    expect(band(shut, "lane-1")).toMatchObject({ folded: true, count: 2, h: FOLDED_LANE_H });
    const rise = (band(open, "lane-1")?.h ?? 0) - FOLDED_LANE_H;
    expect(band(shut, "to-sort")?.y).toBe((band(open, "to-sort")?.y ?? 0) - rise);
    expect(shut.height).toBe(open.height - rise);
    // The stories under it rise with their lane.
    const toSort = band(shut, "to-sort");
    const s2 = shut.cards.find((c) => c.id === "S2");
    expect(s2?.y ?? 0).toBeGreaterThanOrEqual(toSort?.y ?? Number.NaN);
    expect((s2?.y ?? 0) + (s2?.h ?? 0)).toBeLessThanOrEqual((toSort?.y ?? 0) + (toSort?.h ?? 0));
  });

  test("an open lane has its fold button where a reader folds; on paper, none", () => {
    expect(band(layoutBoard(board(), "en", folded()), "lane-1")).toMatchObject({ folded: false });
    expect(band(layoutBoard(board(), "en", folded()), "lane-1")?.foldSaid).toContain("Lot 1");
    expect(band(layoutBoard(board()), "lane-1")?.folded).toBeUndefined();
  });

  test("nothing is let go in a folded lane", () => {
    const shut = layoutBoard(board(), "en", folded("lane-1"));
    const lane = band(shut, "lane-1");
    if (!lane) throw new Error("no band");
    const cards = shut.cards.map((c) => c.x);
    expect(locate(board(), Math.max(...cards) + 4, lane.y + lane.h / 2, undefined, folded("lane-1"))).toEqual(
      {
        kind: "none",
      },
    );
  });

  test("what the board exports keeps every story", () => {
    const svg = exportBoard(board(), "svg", { exportedAt: "2026-12-04T10:00:00.000Z" });
    expect(svg).toContain("Par nom");
    expect(svg).toContain("Carte");
  });
});
