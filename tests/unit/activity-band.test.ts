/**
 * The band of an activity on a story map (T370): an activity owns the columns
 * from its own to the next activity's, as the board already reads; a band across
 * them, in the activities' row, says so and carries its name (N246 on S34).
 */
import { describe, expect, test } from "bun:test";
import { activitySpans } from "../../src/domain/activities.ts";
import { exportBoard } from "../../src/domain/export/index.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { COL_W } from "../../src/domain/layout/timeline.ts";
import { bandMarkup } from "../../src/domain/render/svg.ts";
import { table } from "../support.ts";

const MAP = `
board new "Carte" --format story-map --id carte
add activity "Chercher" --col 2
add step "Taper" --col 2
add step "Filtrer" --col 3
add activity "Acheter" --col 4
add step "Payer" --col 4
add step "Livrer" --col 5
`;

const bands = (script: string) => layoutBoard(table(script).board()).bands;

describe("an activity's columns", () => {
  test("run from its own to the one before the next activity, the last to the last column", () => {
    expect(activitySpans(table(MAP).board())).toEqual([
      { id: "A1", label: "Chercher", from: 2, to: 3 },
      { id: "A2", label: "Acheter", from: 4, to: 5 },
    ]);
  });

  test("a column before the first activity is none's; of two activities in one column, the first owns it", () => {
    const t = table(`${MAP}\nadd activity "Revenir" --col 4\nadd step "Tôt" --col 1`);
    expect(activitySpans(t.board()).map((s) => [s.id, s.from, s.to])).toEqual([
      ["A1", 2, 3],
      ["A2", 4, 5],
    ]);
  });

  test("a board of no activity, or not a story map, has none", () => {
    expect(
      activitySpans(table('board new "Carte" --format story-map --id c\nadd step "Taper" --col 1').board()),
    ).toEqual([]);
    expect(activitySpans(table('board new "ES" --id es\nadd event "Payé" --col 1').board())).toEqual([]);
  });
});

describe("the band of an activity", () => {
  test("spans its columns in the activities' row, named, in the activity's colour", () => {
    const scene = bands(MAP);
    const row = scene.find((b) => b.kind === "row" && b.id === "activity");
    const [first, second] = scene.filter((b) => b.kind === "activity");
    const step = (col: number) => scene.find((b) => b.kind === "step" && b.id === String(col));
    if (!row || !first || !second) throw new Error("no activity row or band");
    expect(first).toMatchObject({ id: "A1", label: "Chercher", y: row.y, h: row.h });
    expect(first.x).toBeGreaterThanOrEqual(step(2)?.x ?? Number.NaN);
    expect(first.x + first.w).toBeLessThanOrEqual((step(3)?.x ?? 0) + COL_W);
    expect(first.w).toBeGreaterThan(COL_W);
    expect(second.x).toBeGreaterThanOrEqual(first.x + first.w);
    expect(first.swatch).toBeDefined();
  });

  test("is drawn behind the cards, its name said to who points at it", () => {
    const band = bands(MAP).find((b) => b.kind === "activity");
    if (!band) throw new Error("no band");
    const markup = bandMarkup({ ...band, label: "Chercher <vite>" });
    expect(markup).toContain('class="band band-activity"');
    expect(markup).toContain(`width="${band.w}"`);
    expect(markup).toContain("<title>Chercher &lt;vite&gt;</title>");
  });

  test("goes out in the SVG export", () => {
    const svg = exportBoard(table(MAP).board(), "svg", { exportedAt: "2026-12-03T10:00:00.000Z" });
    expect(svg.match(/class="band band-activity"/g)?.length).toBe(2);
  });
});
