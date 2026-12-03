/**
 * The C4 container diagram, level 2 (T413): what the system is made of, and who
 * talks to what. Its own workshop, beside the system context: containers and
 * databases under two letters, the person and the systems under level 1's.
 */
import { describe, expect, test } from "bun:test";
import { exportBoard } from "../../src/domain/export/index.ts";
import { findFormat } from "../../src/domain/formats.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { table } from "../support.ts";

const SHOP = `
board new "Boutique" --format c4-container --id boutique
add person "Client"
add container "Site web" --from P1 --edge "visite"
add container "API" --from CT1 --edge "appelle"
add database "Commandes" --from CT2 --edge "lit et écrit"
add external "Stripe" --from CT2 --edge "encaisse via"
`;

describe("the container workshop", () => {
  test("holds a person, containers, databases and systems, each under its prefix", () => {
    const format = findFormat("c4-container");
    expect(format?.layout).toBe("graph");
    expect(format?.types.map((t) => [t.id, t.prefix])).toEqual([
      ["person", "P"],
      ["container", "CT"],
      ["database", "DB"],
      ["system", "Y"],
      ["external", "X"],
    ]);
    expect(
      table(SHOP)
        .board()
        .elements.map((e) => e.id),
    ).toEqual(["P1", "CT1", "CT2", "DB1", "X1"]);
  });

  test("a container and a database share C4's colour, and say which they are in brackets", () => {
    const types = findFormat("c4-container")?.types ?? [];
    const fill = (id: string) => types.find((t) => t.id === id)?.fill;
    expect(fill("database")).toBe(fill("container"));
    const cards = layoutBoard(table(SHOP).board(), "fr").cards;
    expect(cards.find((c) => c.id === "CT1")?.kind).toBe("[Conteneur]");
    expect(cards.find((c) => c.id === "DB1")?.kind).toBe("[Base de données]");
    expect(layoutBoard(table(SHOP).board(), "en").cards.find((c) => c.id === "DB1")?.kind).toBe("[Database]");
  });

  test("is framed as a container diagram, and says where a technology goes", () => {
    const format = findFormat("c4-container");
    expect(format?.framed?.en).toBe("Container diagram");
    expect(format?.types.find((t) => t.id === "container")?.hint?.en).toContain("tech:");
  });
});

describe("from level 1 to level 2", () => {
  test("a system retyped as a container takes the next CT, its links kept", () => {
    const t = table(`
board new "Boutique" --format c4-container --id boutique
add person "Client"
add system "Boutique" --from P1 --edge "passe commande"
`);
    expect(t.do({ kind: "renumber", board: "boutique", id: "Y1", type: "container" })).toBe("CT1");
    expect(t.board().edges).toMatchObject([{ src: "P1", dst: "CT1", label: "passe commande" }]);
  });

  test("a person copied from a context keeps its kind, under a new id", () => {
    const t = table(`
board new "Contexte" --format c4-context --id contexte
add person "Client"
board new "Conteneurs" --format c4-container --id conteneurs
`);
    t.script("copy P1 --board contexte --to-board conteneurs");
    const copied = t.board("conteneurs").elements;
    expect(copied.map((e) => [e.type, e.label])).toEqual([["person", "Client"]]);
  });
});

test("its Mermaid export, until C4Container (T415), is a flowchart that holds every card", () => {
  const mermaid = exportBoard(table(SHOP).board(), "mermaid", { exportedAt: "2026-12-03T10:00:00.000Z" });
  expect(mermaid).toMatch(/^flowchart/m);
  for (const id of ["P1", "CT1", "CT2", "DB1", "X1"]) expect(mermaid).toContain(id);
});
