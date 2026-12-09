/** A story map's lanes in the exports (T364, T404): md, html, mermaid and svg. */
import { describe, expect, test } from "bun:test";
import { exportBoard } from "../../src/domain/export/index.ts";
import { table } from "../support.ts";

const MAP = `
board new "Carte" --format story-map --id carte
add activity "Acheter" --col 1
add story "Recherche simple" --col 1
add story "Paiement" --col 2
add story "Retour" --col 1
lane add "Décembre"
move S2 --lane lane-1
`;
const at = { exportedAt: "2026-12-03T10:00:00.000Z", locale: "fr" as const };
const inLanes = () => table(MAP).board();
const plain = () =>
  table('board new "Carte" --format story-map --id carte\nadd story "Recherche simple" --col 1').board();

describe("the lanes in the exports", () => {
  test("Markdown: a Couloir column in the table, then a section per lane, its stories by column", () => {
    const md = exportBoard(inLanes(), "md", at);
    expect(md).toContain("| Id | Type | Titre | Colonne | Couloir | Détail | Par |");
    expect(md).toMatch(/\| S2 \| [^|]+ \| Paiement \| 2 \| Décembre \|/);
    expect(md).toMatch(/\| S1 \| [^|]+ \| Recherche simple \| 1 \| À trier \|/);
    expect(md).toMatch(/\| A1 \| [^|]+ \| Acheter \| 1 \| {2}\|/);
    const section = md.slice(md.indexOf("## Couloirs"));
    expect(section.split("\n").slice(0, 9)).toEqual([
      "## Couloirs",
      "",
      "### Décembre",
      "",
      "- **S2** Paiement (Colonne 2)",
      "",
      "### À trier",
      "",
      "- **S1** Recherche simple (Colonne 1)",
    ]);
    expect(section).toContain("- **S3** Retour (Colonne 1)");
  });

  test("a version's description goes under its name, in Markdown and HTML (T637)", () => {
    const board = table(`${MAP}lane hint lane-1 "Trouver un livre en 2 min"`).board();
    const md = exportBoard(board, "md", at);
    const section = md.slice(md.indexOf("### Décembre"));
    expect(section.split("\n").slice(0, 5)).toEqual([
      "### Décembre",
      "",
      "Trouver un livre en 2 min",
      "",
      "- **S2** Paiement (Colonne 2)",
    ]);
    expect(exportBoard(board, "html", at)).toMatch(/<h3>Décembre<\/h3>\s*<p>Trouver un livre en 2 min<\/p>/);
  });

  test("HTML: the same column and sections", () => {
    const html = exportBoard(inLanes(), "html", at);
    expect(html).toContain("<th>Couloir</th>");
    expect(html).toContain("<td>Décembre</td>");
    expect(html).toContain("<h2>Couloirs</h2>");
    expect(html).toMatch(
      /<h3>Décembre<\/h3>\s*<ul><li><strong>S2<\/strong> Paiement \(Colonne 2\)<\/li><\/ul>/,
    );
  });

  test("Mermaid: in each step, the stories of a lane in a box of their own, named", () => {
    const mmd = exportBoard(inLanes(), "mermaid", at);
    expect(mmd).toContain('    subgraph step2_lane_1["Décembre"]');
    expect(mmd).toContain('    subgraph step1_to_sort["À trier"]');
    const step2 = mmd.slice(mmd.indexOf('subgraph step2["2"]'));
    expect(step2.indexOf("S2[")).toBeGreaterThan(step2.indexOf("step2_lane_1"));
  });

  test("SVG: a band per lane", () => {
    const svg = exportBoard(inLanes(), "svg", at);
    expect(svg.match(/class="band band-slice"/g)?.length).toBe(2);
    expect(svg).toContain(">À trier<");
  });

  test("a story map of one lane exports as before: no column, no section, no box", () => {
    for (const kind of ["md", "html", "mermaid", "svg"] as const) {
      const text = exportBoard(plain(), kind, at);
      expect(text).not.toContain("Couloir");
      expect(text).not.toContain("band-slice");
      expect(text).not.toContain("_to_sort");
    }
  });
});
