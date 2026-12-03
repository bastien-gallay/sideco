/**
 * A container diagram goes out in Mermaid's own C4 notation (T415): C4Container,
 * a container its technology as its third argument, a database ContainerDb, the
 * people and systems as level 1 writes them.
 */
import { expect, test } from "bun:test";
import { exportBoard } from "../../src/domain/export/index.ts";
import { table } from "../support.ts";

const SHOP = `
board new "Boutique" --format c4-container --id boutique
add person "Client"
detail P1 "Achète en ligne"
add container "API" --from P1 --edge "appelle"
label CT1 tech:Bun
label CT1 tech:Hono
detail CT1 "Sert le \\"catalogue\\""
add database "Commandes" --from CT1 --edge "lit et écrit"
label DB1 tech:PostgreSQL
add container "Site" --from P1
add external "Stripe" --from CT1 --edge "encaisse via"
add system "Logistique"
`;

const mermaid = (script = SHOP) =>
  exportBoard(table(script).board(), "mermaid", { exportedAt: "2026-12-03T10:00:00.000Z" });

test("a container diagram is written as C4Container, titled by its board", () => {
  const lines = mermaid().split("\n");
  expect(lines[0]).toBe("C4Container");
  expect(lines[1]).toBe("  title Boutique");
});

test("each kind takes its C4 macro, a container and a database their technology third", () => {
  const out = mermaid();
  expect(out).toContain('  Person(P1, "Client", "Achète en ligne")');
  expect(out).toContain(`  Container(CT1, "API", "Bun, Hono", "Sert le 'catalogue'")`);
  expect(out).toContain('  ContainerDb(DB1, "Commandes", "PostgreSQL")');
  expect(out).toContain('  Container(CT2, "Site")');
  expect(out).toContain('  System_Ext(X1, "Stripe")');
  expect(out).toContain('  System(Y1, "Logistique")');
});

test("a description without a technology keeps its place, after an empty one", () => {
  expect(mermaid(`${SHOP}\ndetail CT2 "La vitrine"`)).toContain('  Container(CT2, "Site", "", "La vitrine")');
});

test("its links are relations, named by their label", () => {
  const out = mermaid();
  expect(out).toContain('  Rel(P1, CT1, "appelle")');
  expect(out).toContain('  Rel(CT1, DB1, "lit et écrit")');
  expect(out).toContain('  Rel(P1, CT2, "")');
});

test("a context board still goes out as C4Context", () => {
  const context = 'board new "C" --format c4-context --id c\nadd person "Client"';
  expect(mermaid(context).split("\n")[0]).toBe("C4Context");
});
