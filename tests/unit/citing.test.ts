import { describe, expect, test } from "bun:test";
import { answering, citableOf, citing } from "../../src/web/citing.ts";
import { table } from "../support.ts";

describe("a # being typed offers the cards (T344)", () => {
  test("the # before the caret, and what follows it, from the start of a word", () => {
    expect(citing("Voir #T3", 8)).toEqual({ from: 5, query: "T3" });
    expect(citing("#", 1)).toEqual({ from: 0, query: "" });
    expect(citing("(#pai", 5)).toEqual({ from: 1, query: "pai" });
    expect(citing("Voir #T3 puis", 13)).toBeUndefined();
    expect(citing("a#T3", 4)).toBeUndefined();
    expect(citing("Voir #T3", 3)).toBeUndefined();
  });

  const CARDS = [
    { id: "T12", label: "Payer en ligne" },
    { id: "T3", label: "Relire" },
    { id: "S31", label: "Paiement refusé" },
  ];
  const ids = (query: string, limit?: number) => answering(CARDS, query, limit).map((c) => c.id);

  test("by the start of the id first, then by the words of the title, whatever their case and accents, a few at most", () => {
    expect(ids("")).toEqual(["T12", "T3", "S31"]);
    expect(ids("t1")).toEqual(["T12"]);
    expect(ids("pai")).toEqual(["S31"]);
    expect(ids("refuse")).toEqual(["S31"]);
    expect(ids("s")).toEqual(["S31"]);
    expect(ids("zz")).toEqual([]);
    expect(ids("", 2)).toEqual(["T12", "T3"]);
  });
});

describe("a # being typed offers the open notes too, after the cards (T432)", () => {
  test("the cards of every board, the one shown first, then the discussions still open", () => {
    const t = table(`
board new "Archive" --format kanban --id archive
add task "Ranger"
board new "Sprint" --format kanban --id sprint
add task "Écrire"
`);
    t.script('note "Qui relit ?" --on T2', "agent", "sprint");
    t.script('note "Et la date ?"', "agent", "sprint");
    t.script('reply N1 "Moi"', "agent", "sprint");
    t.script("resolve N2", "agent", "sprint");
    t.script('note "Archiver quand ?" --on T1', "agent", "archive");
    expect(citableOf(t.ws, "sprint")).toEqual([
      { id: "T2", label: "Écrire" },
      { id: "T1", label: "Ranger" },
      { id: "N1", label: "Qui relit ?" },
      { id: "N4", label: "Archiver quand ?" },
    ]);
  });
});
