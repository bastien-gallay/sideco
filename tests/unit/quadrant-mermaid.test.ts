/**
 * An impact / effort board in Mermaid as a quadrantChart (S524, T670): each card a point in its cell, the
 * cells named as the board's lanes, which its workshop sets, four; the axes as the board names them.
 */
import { describe, expect, test } from "bun:test";
import { exportBoard } from "../../src/domain/export/index.ts";
import { toMermaid } from "../../src/domain/export/mermaid.ts";
import { table } from "../support.ts";

const SORT = `board new "Tri" --format impact-effort --id w
add item "Cache" --lane quick
add item "Refonte" --lane bet
add item "Logo" --lane avoid
add item "Doc" --lane quick`;

/** The diagram under the `%% lossy:` lines that open it (T681): the lanes' hints, which it does not draw. */
const diagram = (mermaid: string): string => mermaid.replace(/^(?:%%[^\n]*\n)*/, "");

/** Each point as Mermaid draws it: its name, and where it stands from 0 to 1 on each axis. */
const points = (mermaid: string) =>
  [...mermaid.matchAll(/^ {2}"(.+)": \[([\d.]+), ([\d.]+)\]$/gm)].map(([, name, x, y]) => ({
    name,
    x: Number(x),
    y: Number(y),
  }));

describe("impact / effort in Mermaid (T670)", () => {
  test("a quadrantChart, its title, its axes, and its cells named as the lanes, read row after row", () => {
    const mermaid = toMermaid(table(SORT).board());
    expect(diagram(mermaid).split("\n").slice(0, 8)).toEqual([
      "quadrantChart",
      "  title Tri",
      '  x-axis "low Effort" --> "high Effort"',
      '  y-axis "low Impact" --> "high Impact"',
      // Mermaid counts its cells from the top right, against the clock.
      '  quadrant-1 "Big bets"',
      '  quadrant-2 "Quick wins"',
      '  quadrant-3 "Fill-ins"',
      '  quadrant-4 "Avoid"',
    ]);
  });

  test("each card stands in its own cell, apart from the others of it", () => {
    const at = points(toMermaid(table(SORT).board()));
    expect(at.map((p) => p.name)).toEqual(["I1 Cache", "I2 Refonte", "I3 Logo", "I4 Doc"]);
    const cell = (p: { x: number; y: number }) =>
      `${p.x < 0.5 ? "low" : "high"} effort, ${p.y > 0.5 ? "high" : "low"} impact`;
    expect(at.map(cell)).toEqual([
      "low effort, high impact",
      "high effort, high impact",
      "high effort, low impact",
      "low effort, high impact",
    ]);
    // Two cards of one cell do not stand on each other, and none on a cell's edge.
    expect(at[0]).not.toEqual({ ...at[3], name: at[0]?.name });
    for (const p of at) for (const v of [p.x, p.y]) expect(v > 0 && v < 1 && v !== 0.5).toBe(true);
  });

  test("the board's own names: axes, ends, lanes; in French", () => {
    const board = table(`${SORT}\naxis x "Coût" "Bas" "Haut"\nlane quick "Tout de suite"`).board();
    const mermaid = toMermaid(board, "fr");
    expect(mermaid).toContain(
      '  x-axis "Coût Bas" --> "Coût Haut"\n  y-axis "Impact faible" --> "Impact fort"\n',
    );
    expect(mermaid).toContain('  quadrant-2 "Tout de suite"\n');
  });

  test("a name keeps its marks between quotes, only its quotes and line breaks left out", () => {
    const mermaid = toMermaid(
      table(
        `board new "Tri: v2" --format impact-effort --id w\nadd item "A: [b] \\"c\\"" --lane fill`,
      ).board(),
    );
    expect(mermaid).toContain("  title Tri: v2\n");
    expect(points(mermaid).map((p) => p.name)).toEqual(["I1 A: [b] c"]);
  });

  test("links, which a quadrantChart cannot draw, are said lost", () => {
    const mermaid = toMermaid(table(`${SORT}\nlink I1 I2`).board());
    expect(mermaid).toContain("%% lossy: links between cards are not kept\nquadrantChart\n");
  });

  test("a name beginning with a backtick, which Mermaid would read as markdown, begins with an apostrophe", () => {
    const mermaid = toMermaid(table(`${SORT}\nlane quick "\`npm\` fixes"`).board());
    expect(mermaid).toContain(`  quadrant-2 "'npm\` fixes"\n`);
  });

  test("a title keeps its quotes, on one line", () => {
    expect(
      toMermaid(table('board new "Le \\"grand\\" tri" --format impact-effort --id w').board()),
    ).toContain('  title Le "grand" tri\n');
  });

  test("an empty board is its cells, no point", () => {
    const mermaid = toMermaid(table('board new "Vide" --format impact-effort --id w').board());
    expect(diagram(mermaid).split("\n")).toHaveLength(8);
    expect(points(mermaid)).toEqual([]);
  });

  test("a card done wears its sign in its name", () => {
    const names = points(toMermaid(table(`${SORT}\ndone I1`).board())).map((p) => p.name);
    expect(names[0]).toBe("I1 ✓ Cache");
  });

  test("the Markdown export carries the chart", () => {
    expect(exportBoard(table(SORT).board(), "md", { exportedAt: "x" })).toContain(
      "```mermaid\n%% lossy: the hints of the lanes are not kept\nquadrantChart\n",
    );
  });
});
