/**
 * A frame goes out with its cards in it (T486, S456): a C4 system that holds its
 * containers is written as Mermaid's System_Boundary, its cards inside, its links
 * after. One level: a frame is never inside another. Read from the parent field
 * alone (T455), whatever the drawing of the frame.
 */
import { expect, test } from "bun:test";
import { exportBoard } from "../../src/domain/export/index.ts";
import { FLOW } from "../../src/domain/formats/flow.ts";
import { framesOf } from "../../src/domain/parent.ts";
import { table } from "../support.ts";

const SHOP = `
board new "Boutique" --format c4-container --id boutique
add person "Client"
add system "Boutique en ligne"
detail Y1 "Vend le catalogue"
add container "API" --from P1 --edge "appelle"
add container "Site" --from P1
add external "Stripe" --from CT1 --edge "encaisse via"
attach CT1 Y1
attach CT2 Y1
`;

const mermaid = (script = SHOP): string =>
  exportBoard(table(script).board(), "mermaid", { exportedAt: "2026-12-06T10:00:00.000Z" });

test("a system that holds containers is a System_Boundary, its containers inside", () => {
  const out = mermaid(SHOP.replace('detail Y1 "Vend le catalogue"\n', ""));
  expect(out).toContain(
    [
      '  System_Boundary(Y1, "Boutique en ligne") {',
      '    Container(CT1, "API")',
      '    Container(CT2, "Site")',
      "  }",
    ].join("\n"),
  );
  expect(out).not.toContain("System(Y1");
  expect(out).toContain('  Person(P1, "Client")');
  expect(out).toContain('  System_Ext(X1, "Stripe")');
});

test("the links come after the boundary, each by its own ends", () => {
  const lines = mermaid().split("\n");
  const end = lines.indexOf("  }");
  expect(lines.findIndex((line) => line.startsWith("  Rel(P1, CT1"))).toBeGreaterThan(end);
  expect(lines).toContain('  Rel(CT1, X1, "encaisse via")');
});

test("a frame with a description is written in its boundary too, a System that keeps it (T490, N404)", () => {
  const out = mermaid();
  expect(out).toContain(
    [
      '  System_Boundary(Y1_frame, "Boutique en ligne") {',
      '    System(Y1, "Boutique en ligne", "Vend le catalogue")',
      '    Container(CT1, "API")',
    ].join("\n"),
  );
  expect(out).not.toContain("lossy");
});

test("a system with no card in it stays a System", () => {
  expect(mermaid(`${SHOP}\ndetach CT1\ndetach CT2`)).toContain(
    '  System(Y1, "Boutique en ligne", "Vend le catalogue")',
  );
});

test("on a board drawn as a flowchart, a frame is a subgraph, its cards in it, without the ↳", () => {
  // No such board holds cards yet: a flow's action is made to, for this test alone.
  const action = FLOW.types.find((type) => type.id === "action");
  if (!action) throw new Error("flow has no action");
  const was = action.frames;
  action.frames = ["action"];
  try {
    const out = mermaid(`board new "Parcours" --format flow --id parcours
add action "Payer"
add action "Saisir la carte"
add action "Valider"
attach F2 F1
attach F3 F1
link F2 F3
add outcome "Payé" --from F1`);
    expect(out).toContain(
      ['  subgraph F1["Payer"]', '    F2["Saisir la carte"]', '    F3["Valider"]', "  end"].join("\n"),
    );
    expect(out).toContain("  F2 --> F3");
    expect(out).toContain("  F1 --> O1");
  } finally {
    action.frames = was;
  }
});

test("a link to the frame itself reaches the System written in its boundary: nothing is lost (T490)", () => {
  const out = mermaid(
    `${SHOP.replace('detail Y1 "Vend le catalogue"\n', "")}\nadd person "Gestionnaire"\nlink P2 Y1 "administre"\nlink Y1 CT1 "contient"`,
  );
  expect(out).toContain(
    '  System_Boundary(Y1_frame, "Boutique en ligne") {\n    System(Y1, "Boutique en ligne")',
  );
  expect(out).toContain('  Rel(P2, Y1, "administre")');
  expect(out).toContain('  Rel(Y1, CT1, "contient")');
  expect(out).not.toContain("lossy");
});

test("a database in the frame is written inside it too", () => {
  const out = mermaid(`${SHOP}\nadd database "Commandes" --from CT1\nattach DB1 Y1`);
  expect(out).toContain('    ContainerDb(DB1, "Commandes")\n  }');
});

test("a story that splits into tasks is no frame", () => {
  const t = table(`board new "Sprint" --format kanban --id sprint
add story "Payer"
add task "Saisir" --from S1`);
  expect(framesOf(t.board()).size).toBe(0);
  expect(exportBoard(t.board(), "mermaid", { exportedAt: "2026-12-06T10:00:00.000Z" })).not.toContain(
    "subgraph",
  );
});
