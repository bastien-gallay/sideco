/**
 * A retro's piles in its exports (S524, T669): md and html name each pile, its top first; Mermaid, which has no
 * pile, says each one in a `%% lossy:` line; an Excalidraw drawing lays the sheets of a pile under its top, as
 * the svg and the page do, so that a card under it is not lost without a sign.
 */
import { describe, expect, test } from "bun:test";
import { exportBoard } from "../../src/domain/export/index.ts";
import { table } from "../support.ts";

const META = { exportedAt: "2026-12-10T10:00:00.000Z" };
const RETRO = `board new "Rétro" --format retro --id r
add point "Les tests" --lane went-well
add point "La CI" --lane went-well
add point "Les revues" --lane went-well
add point "Seul" --lane went-badly
gather Q1 Q2 Q3
top Q2`;

const board = () => table(RETRO).board();

describe("a retro's piles in its exports (T669)", () => {
  test("md names each pile, its top first, under its heading", () => {
    const md = exportBoard(board(), "md", META);
    expect(md).toContain("## Piles\n\n- Q2 La CI, on top of Q1 Les tests, Q3 Les revues\n");
    expect(md).not.toContain("Q4 Seul,");
  });

  test("md in French says it in French", () => {
    const md = exportBoard(board(), "md", { ...META, locale: "fr" });
    expect(md).toContain("## Piles\n\n- Q2 La CI, au-dessus de Q1 Les tests, Q3 Les revues\n");
  });

  test("html names each pile", () => {
    const html = exportBoard(board(), "html", META);
    expect(html).toContain(
      "<h2>Piles</h2>\n<ul>\n<li>Q2 La CI, on top of Q1 Les tests, Q3 Les revues</li>\n</ul>",
    );
  });

  test("Mermaid, which draws no pile, says each one lost", () => {
    const mermaid = exportBoard(board(), "mermaid", META);
    expect(mermaid).toContain("%% lossy: Q2 is a pile, on top of Q1, Q3: drawn loose\n");
  });

  test("a board with no pile says none", () => {
    const loose = table('board new "R" --format retro --id r\nadd point "Un" --lane keep').board();
    for (const out of ["md", "html", "mermaid"] as const)
      expect(exportBoard(loose, out, META)).not.toMatch(/Piles|is a pile/);
  });

  test("Excalidraw lays a sheet under the top for each card under it, a few at most", () => {
    const drawing = JSON.parse(exportBoard(board(), "excalidraw", META));
    const sheets = drawing.elements.filter((e: { id: string }) => e.id.startsWith("Q2-sheet-"));
    expect(sheets).toHaveLength(2);
    const top = drawing.elements.find((e: { id: string }) => e.id === "Q2");
    // Behind the top: drawn before it, each a step further down and right.
    const at = (id: string) => drawing.elements.findIndex((e: { id: string }) => e.id === id);
    for (const sheet of sheets) {
      expect(at(sheet.id)).toBeLessThan(at("Q2"));
      expect(sheet.x).toBeGreaterThan(top.x);
      expect(sheet.y).toBeGreaterThan(top.y);
    }
  });

  test("a card of the group in another lane is no part of the pile, as on the page", () => {
    const spread = table(`${RETRO}\nmove Q3 --lane went-badly`).board();
    expect(exportBoard(spread, "md", META)).toContain("- Q2 La CI, on top of Q1 Les tests\n");
    expect(exportBoard(spread, "mermaid", META)).toContain(
      "%% lossy: Q2 is a pile, on top of Q1: drawn loose\n",
    );
  });

  test("a label's line break and marks keep the pile one item, said safely", () => {
    const odd = table(`board new "R" --format retro --id r
add point "A <b> & \\nB" --lane keep
add point "C" --lane keep
gather Q1 Q2`).board();
    const md = exportBoard(odd, "md", META);
    const item = md.split("\n").find((line) => line.startsWith("- Q1 "));
    expect(item).toContain("on top of Q2 C");
    expect(exportBoard(odd, "html", META)).toContain("<li>Q1 A &lt;b&gt; &amp;");
  });

  test("Excalidraw marks a pile of more than four: its last sheet dotted, its count at its foot, all one group", () => {
    const points = Array.from({ length: 9 }, (_, i) => `add point "P${i + 1}" --lane keep`).join("\n");
    const ids = Array.from({ length: 9 }, (_, i) => `Q${i + 1}`).join(" ");
    const drawing = JSON.parse(
      exportBoard(
        table(`board new "R" --format retro --id r\n${points}\ngather ${ids}`).board(),
        "excalidraw",
        META,
      ),
    );
    const of = (id: string) => drawing.elements.find((e: { id: string }) => e.id === id);
    expect(of("Q1-sheet-1").strokeStyle).toBe("dotted");
    expect(of("Q1-pile-count").text).toBe("×9");
    for (const id of ["Q1", "Q1-text", "Q1-sheet-1", "Q1-pile-count"])
      expect(of(id).groupIds).toEqual(["pile-Q1"]);
  });
});
