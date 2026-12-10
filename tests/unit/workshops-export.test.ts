/**
 * Every workshop leaves and comes back whole (S524, T668): a board of each, with its own gestures made
 * (piles, parents, frames, lanes, axes, places), exports in every format without breaking, and its json
 * file reads back as the same board. A workshop added to FORMATS without its board here fails.
 */
import { describe, expect, test } from "bun:test";
import { describeBoard } from "../../src/domain/digest.ts";
import { EXPORT_FORMATS, exportBoard } from "../../src/domain/export/index.ts";
import { fromModel } from "../../src/domain/export/model.ts";
import { FORMATS } from "../../src/domain/formats.ts";
import { Table, table } from "../support.ts";

const META = { exportedAt: "2026-12-10T10:00:00.000Z" };

/** A board of each workshop, its own gestures made: what an export or a round trip could lose. */
const BOARDS: Record<string, string> = {
  "event-storming": `board new "Commande" --format event-storming --id w
add actor "Client" --col 1
add command "Passer" --col 2 --detail "Règle : payer d'abord\\nExemple : carte"
add event "Passée" --col 3
link C1 E1 "produit"
note "Et l'annulation ?" --on E1`,
  flow: `board new "Livraison" --format flow --id w
add action "Recevoir"
add decision "En stock ?" --from F1
add outcome "Expédiée" --from D1 --edge oui
placing hand
place F1 40 60`,
  kanban: `board new "Sprint" --format kanban --id w
add story "Payer" --lane todo
add task "Brancher la banque" --lane doing
add blocker "Clé absente" --lane doing
attach T1 S1
label T1 type:bug prio:haute
view folded`,
  "story-map": `board new "Parcours" --format story-map --id w
lane add "Lot 1"
add activity "Acheter" --col 1
add step "Choisir" --col 1
add story "Voir le prix" --col 1 --lane lane-1
add story "Comparer" --col 1`,
  retro: `board new "Rétro" --format retro --id w
add point "Les tests" --lane went-well
add point "La CI" --lane went-well
add point "Les revues" --lane went-badly
gather Q1 Q2
top Q2
add action "Garder la CI" --lane try`,
  "impact-effort": `board new "Tri" --format impact-effort --id w
axis x "Coût" "Bas" "Haut"
add item "Cache" --lane quick
add item "Réécrire" --lane avoid`,
  "c4-context": `board new "Boutique" --format c4-context --id w
add person "Client"
add system "Boutique" --from P1 --edge "achète"
add external "Banque" --from Y1 --edge "débite"
placing hand
place Y1 300 120`,
  "c4-container": `board new "Conteneurs" --format c4-container --id w
add system "Boutique"
add container "Site" --detail "Bun"
add database "Commandes"
attach CT1 Y1
attach DB1 Y1
link CT1 DB1 "lit"`,
  "class-diagram": `board new "Modèle" --format class-diagram --id w
add class "Commande" --detail "id: string\\ntotal(): number"
add class "Ligne" --from CL1 --edge "1..*"`,
  sequence: `board new "Paiement" --format sequence --id w
add person "Client"
add system "Banque"
link P1 Y1 "Débiter"`,
};

/**
 * A board as its reading says it, details whole: its first line left out, which says the seq it was made at,
 * and its notes' lines, a discussion the file does not carry; its focus and the rest kept.
 */
const body = (t: Table): string =>
  describeBoard(t.board(), { details: true })
    .split("\n")
    .slice(1)
    .filter((line) => line !== "open notes" && !/^\s+N\d+ by /.test(line))
    .join("\n");

/** What each format says of the board: its title where the format has room for one, and a reading it can be opened with. */
const SAYS: Record<string, (text: string, title: string) => boolean> = {
  md: (text, title) =>
    (text.split("\n")[0] ?? "").startsWith("# ") && (text.split("\n")[0] ?? "").includes(title),
  html: (text, title) => text.includes(title) && text.startsWith("<!doctype html>"),
  svg: (text, title) => text.includes(title) && text.trimStart().startsWith("<svg"),
  json: (text, title) => JSON.parse(text).title === title,
  // A Mermaid diagram, under its title when it has one; an Excalidraw drawing that opens: no title of its own.
  mermaid: (text, title) => {
    const [, said, diagram = ""] = /^(?:---\ntitle: ([^\n]*)\n---\n)?([\s\S]*)$/.exec(text) ?? [];
    const kinds =
      /^(?:%%[^\n]*\n)*(?:flowchart|kanban|C4Context|C4Container|classDiagram|sequenceDiagram|quadrantChart)\b/;
    return (said === undefined || said === title) && kinds.test(diagram);
  },
  excalidraw: (text) => JSON.parse(text).type === "excalidraw",
};

const made = (format: string): Table => {
  const script = BOARDS[format];
  if (!script) throw new Error(`no board for ${format}: add one to BOARDS`);
  return table(script);
};

describe("every workshop leaves and comes back whole (S524)", () => {
  test("each workshop has its board here", () => {
    expect(Object.keys(BOARDS).sort()).toEqual(FORMATS.map((f) => f.id).sort());
  });

  test.each(FORMATS.map((f) => f.id))(
    "%s exports in every format, each saying what it can, ending in one newline",
    (format) => {
      const board = made(format).board();
      expect(Object.keys(SAYS).sort()).toEqual([...EXPORT_FORMATS].sort());
      for (const out of EXPORT_FORMATS) {
        const text = exportBoard(board, out, META);
        const says = SAYS[out]?.(text, board.title) ?? false;
        // A card at least, one in no pile: an export that dropped them all would still say its title.
        const label = board.elements.at(-1)?.label ?? "";
        expect({
          format,
          out,
          card: text.includes(label) || text.includes(JSON.stringify(label).slice(1, -1)),
        }).toEqual({ format, out, card: true });
        expect({ format, out, says, ends: /[^\n]\n$/.test(text) }).toEqual({
          format,
          out,
          says: true,
          ends: true,
        });
      }
    },
  );

  test.each(FORMATS.map((f) => f.id))("%s comes back from its json file as it left", (format) => {
    const original = made(format);
    const copy = new Table();
    for (const command of fromModel(JSON.parse(exportBoard(original.board(), "json", META)), "w"))
      copy.do(command);
    expect(body(copy)).toBe(body(original));
    const placed = (t: Table) => ({
      byHand: t.board().byHand,
      at: t.board().elements.map((e) => [e.id, e.at]),
    });
    expect(placed(copy)).toEqual(placed(original));
  });
});
