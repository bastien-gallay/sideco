/**
 * A class diagram goes out as Mermaid's classDiagram (T411): a class a card, its
 * properties as they are written, one a line; a link an association, named by its
 * label. What Mermaid reads in a property, + - # ~ and the rest, is left to it.
 */
import { expect, test } from "bun:test";
import { exportBoard } from "../../src/domain/export/index.ts";
import { table } from "../support.ts";

const MODEL = `
board new "Modèle" --format class-diagram --id modele
add class "Board"
detail CL1 "- id: string\\n+ elements: Element[]\\n\\n#seq: number"
add class "Element card" --from CL1 --edge "contient"
add class "Edge" --from CL1
`;

const mermaid = (script = MODEL) =>
  exportBoard(table(script).board(), "mermaid", { exportedAt: "2026-12-03T10:00:00.000Z" });

test("a class diagram is written as a classDiagram, titled by its board", () => {
  const lines = mermaid().split("\n");
  expect(lines.slice(0, 4)).toEqual(["---", "title: Modèle", "---", "classDiagram"]);
});

test("each class is named by its card, its properties as written, the empty lines left out", () => {
  const out = mermaid();
  expect(out).toContain(
    [
      '  class CL1["Board"] {',
      "    - id: string",
      "    + elements: Element[]",
      "    #seq: number",
      "  }",
    ].join("\n"),
  );
  expect(out).toContain('  class CL2["Element card"]');
  expect(out).not.toContain('class CL2["Element card"] {');
});

test("a link is an association, named by its label when it has one", () => {
  const out = mermaid();
  expect(out).toContain("  CL1 --> CL2 : contient");
  expect(out).toMatch(/^ {2}CL1 --> CL3$/m);
});

test("what would end a class or its name early is kept out of it", () => {
  const out = mermaid(
    'board new "M" --format class-diagram --id m\nadd class "Dire \\"oui\\""\ndetail CL1 "ok: bool }\\n{ caché"',
  );
  expect(out).toContain('  class CL1["Dire #quot;oui#quot;"] {');
  expect(out).toContain("    ok: bool");
  expect(out).toContain("    caché");
  const named = mermaid(
    'board new "M" --format class-diagram --id m\nadd class "A"\nadd class "B" --from CL1 --edge "lit; écrit: tout"',
  );
  expect(named).toContain("  CL1 --> CL2 : lit écrit tout");
});
