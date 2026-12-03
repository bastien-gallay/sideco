/**
 * A container's technology, as C4 writes it (T414): a tech: label, shown in the
 * brackets of its kind, [Container: Bun]. No new field: the label is written and
 * removed as any other, from the page or by `sideco label`.
 */
import { describe, expect, test } from "bun:test";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { table } from "../support.ts";

const SHOP = `
board new "Boutique" --format c4-container --id boutique
add person "Client"
add container "API" --from P1 --edge "appelle"
label CT1 tech:Bun
add database "Commandes" --from CT1
label DB1 tech:PostgreSQL
label DB1 prio:haute
add container "Site"
`;

const cardOf = (id: string, locale: "en" | "fr" = "en", script = SHOP) => {
  const card = layoutBoard(table(script).board(), locale).cards.find((c) => c.id === id);
  if (!card) throw new Error(`no card ${id}`);
  return card;
};

describe("a C4 card's technology", () => {
  test("is said in the brackets of its kind, in the reader's language", () => {
    expect(cardOf("CT1").kind).toBe("[Container: Bun]");
    expect(cardOf("DB1", "fr").kind).toBe("[Base de données : PostgreSQL]");
  });

  test("says every technology its tech: labels give, none lost with its chip", () => {
    const two = `${SHOP}\nlabel CT1 Tech:Hono`;
    expect(cardOf("CT1", "en", two).kind).toBe("[Container: Bun, Hono]");
    expect(cardOf("CT1", "en", two).labels).toBeUndefined();
  });

  test("leaves the kind alone when no tech: label says it", () => {
    expect(cardOf("CT2").kind).toBe("[Container]");
    expect(cardOf("P1", "fr").kind).toBe("[Personne]");
  });

  test("is not said twice: its chip leaves the card, the other labels stay", () => {
    expect(cardOf("CT1").labels).toBeUndefined();
    expect(cardOf("DB1").labels).toEqual(["prio:haute"]);
    expect(cardOf("CT1").h).toBe(cardOf("CT2").h);
  });

  test("off a C4, a tech: label stays a chip like any other", () => {
    const kanban = 'board new "K" --format kanban --id k\nadd task "Migrer" --lane todo\nlabel T1 tech:Bun';
    const card = layoutBoard(table(kanban).board()).cards[0];
    expect(card?.labels).toEqual(["tech:Bun"]);
    expect(card?.kind).toBeUndefined();
  });
});
