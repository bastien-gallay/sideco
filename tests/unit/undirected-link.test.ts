/**
 * A link without a direction (T332): a plain relation between two cards, drawn
 * with no arrow. It is a field of the link, so a journal written before it
 * replays as it was: every link it holds points from its start to its end.
 */
import { describe, expect, test } from "bun:test";
import { toMermaid } from "../../src/domain/export/mermaid.ts";
import { kinOf } from "../../src/domain/kin.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { connectorMarkup } from "../../src/domain/render/svg.ts";
import { ORDERING, type Table, table } from "../support.ts";

const edge = (t: Table, src: string, dst: string, board?: string) =>
  t.board(board).edges.find((e) => e.src === src && e.dst === dst);

describe("a link without a direction (T332)", () => {
  test("is laid by --undirected, and a link of the journal before it keeps its direction", () => {
    const t = table(ORDERING).script("link C1 R1 --undirected");
    expect(edge(t, "C1", "R1")?.undirected).toBe(true);
    expect(t.events.at(-1)).toMatchObject({ event: "EdgeAdded", src: "C1", dst: "R1", undirected: true });
    expect(edge(t, "C1", "E1")?.undirected).toBeUndefined();
  });

  test("keeps its kind when it is named again, and --directed gives it its arrow back", () => {
    const t = table(ORDERING).script("link C1 R1 --undirected").script('link C1 R1 "avec"');
    expect(edge(t, "C1", "R1")).toMatchObject({ label: "avec", undirected: true });
    t.script("link E1 R1 --undirected");
    expect(edge(t, "E1", "R1")?.undirected).toBe(true);
    t.script("link E1 R1 --directed");
    expect(edge(t, "E1", "R1")?.undirected).toBeUndefined();
    // Asked for what it already is, nothing is sent.
    const seq = t.seq;
    t.script("link E1 R1 --directed");
    expect(t.seq).toBe(seq);
  });

  test("turned round or moved by one end, it stays without a direction", () => {
    const t = table(ORDERING).script("link C1 R1 --undirected").script("reverse C1 R1");
    expect(edge(t, "R1", "C1")?.undirected).toBe(true);
    t.script("relink R1 C1 --to E1");
    expect(edge(t, "R1", "E1")?.undirected).toBe(true);
  });

  test("an undo gives it back the direction it had", () => {
    const t = table(ORDERING).script("link E1 R1 --undirected", "human");
    expect(edge(t, "E1", "R1")?.undirected).toBe(true);
    t.do({ kind: "undo", board: "commande" }, "human");
    expect(edge(t, "E1", "R1")?.undirected).toBeUndefined();
  });

  test("is no split between a story and a task: only a relation (D5)", () => {
    const t = table(`
board new "Sprint" --format kanban --id sprint
add story "Payer en ligne" --alias pay
add task "Brancher la banque" --alias bank
link @pay @bank --undirected
`);
    const [pay, bank] = t.board().elements.map((e) => e.id) as [string, string];
    expect(kinOf(t.board(), pay).children).toEqual([]);
    expect(kinOf(t.board(), bank).parent).toBeUndefined();
  });

  test("nor does it gather two points of a retro (D5)", () => {
    const t = table(`
board new "Rétro" --format retro --id retro
add point "Trop de réunions" --lane went-badly --alias a
add point "Réunions longues" --lane went-badly --alias b
link @a @b --undirected
`);
    const [a, b] = t.board().elements.map((e) => e.id) as [string, string];
    expect(kinOf(t.board(), a).children).toEqual([]);
    expect(kinOf(t.board(), b).parent).toBeUndefined();
  });

  test("is drawn with no arrowhead, in the page and the SVG", () => {
    const t = table(ORDERING).script("link C1 R1 --undirected");
    const conn = (src: string, dst: string) =>
      layoutBoard(t.board()).connectors.find((c) => c.src === src && c.dst === dst);
    expect(connectorMarkup(conn("C1", "R1") ?? fail())).not.toContain("marker-end");
    expect(connectorMarkup(conn("C1", "E1") ?? fail())).toContain("marker-end");
  });

  test("is written --- in a Mermaid flowchart, BiRel in a C4 with its approximation said", () => {
    const flow = table(`
board new "Chemin" --format flow --id chemin
add action "Commander" --alias a
add action "Payer" --alias b
link @a @b "avec" --undirected
`);
    expect(toMermaid(flow.board())).toMatch(/ F\d+ ---\|"avec"\| F\d+/);
    const c4 = table(`
board new "Système" --format c4-context --id sys
add person "Client" --alias p
add system "Boutique" --alias s
link @p @s "utilise" --undirected
`);
    const said = toMermaid(c4.board());
    expect(said).toMatch(/BiRel\(\w+, \w+, "utilise"\)/);
    expect(said).toContain("%% approximate: a link without a direction is written BiRel");
  });
});

function fail(): never {
  throw new Error("no connector");
}
