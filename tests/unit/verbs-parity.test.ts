/**
 * One table of the card, link and note verbs for the command line and the MCP
 * tools (T391): a line of `sideco` and a call of a tool give the same command.
 */
import { describe, expect, test } from "bun:test";
import { boardAction, tokenize } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { VERBS } from "../../src/domain/verbs.ts";
import { CARDS, commandFor, LINKS, NOTES, type Writing } from "../../src/server/mcp-write.ts";
import { table } from "../support.ts";

const TOOLS: Record<string, Writing> = { cards: CARDS, links: LINKS, notes: NOTES };

/** A line of the command line, and the same as a tool's call. */
const SAME: [string, string, string, Record<string, unknown>][] = [
  [
    'add policy "Réserver" --col 2 --from E1 --edge puis --detail "Dès la commande" --alias r',
    "cards",
    "add",
    {
      type: "policy",
      title: "Réserver",
      col: 2,
      from: "E1",
      edge: "puis",
      detail: "Dès la commande",
      alias: "r",
    },
  ],
  ['rename E1 "Payée"', "cards", "rename", { card: "E1", title: "Payée" }],
  ['detail E1 "Une règle"', "cards", "detail", { card: "E1", detail: "Une règle" }],
  ['detail E1 ""', "cards", "detail", { card: "E1", detail: "" }],
  ["move E1 --col 2 --before C1", "cards", "move", { card: "E1", col: 2, before: "C1" }],
  ["move E1 C1 --to-board suite", "cards", "move", { cards: ["E1", "C1"], to_board: "suite" }],
  ["copy E1 --to-board suite --lane todo", "cards", "copy", { card: "E1", to_board: "suite", lane: "todo" }],
  ["rm E1", "cards", "rm", { card: "E1" }],
  ["done E1", "cards", "done", { card: "E1" }],
  ["undone E1", "cards", "undone", { card: "E1" }],
  ["label E1 type:bug @ana", "cards", "label", { card: "E1", labels: ["type:bug", "@ana"] }],
  ["unlabel E1 type:bug", "cards", "unlabel", { card: "E1", labels: ["type:bug"] }],
  ["attach T1 S1", "cards", "attach", { card: "T1", parent: "S1" }],
  ["detach T1", "cards", "detach", { card: "T1" }],
  ["retype T1 story S9", "cards", "retype", { card: "T1", type: "story", new_id: "S9" }],
  ["gather Q1 Q2", "cards", "gather", { cards: ["Q1", "Q2"] }],
  ["ungather Q2", "cards", "ungather", { card: "Q2" }],
  ["top Q2", "cards", "top", { card: "Q2" }],
  ['link E1 C1 "puis"', "links", "link", { src: "E1", dst: "C1", label: "puis" }],
  ["unlink E1 C1", "links", "unlink", { src: "E1", dst: "C1" }],
  ["reverse E1 C1", "links", "reverse", { src: "E1", dst: "C1" }],
  ["relink E1 C1 --to C2", "links", "relink", { src: "E1", dst: "C1", to: "C2" }],
  ["relink E1 C1 --from C2", "links", "relink", { src: "E1", dst: "C1", from: "C2" }],
  ['note "Qui paie ?" --on E1 --alias q', "notes", "note", { text: "Qui paie ?", card: "E1", alias: "q" }],
  ['reply N1 "Le client"', "notes", "reply", { note: "N1", text: "Le client" }],
  ["resolve N1", "notes", "resolve", { note: "N1" }],
  ["unresolve N1", "notes", "unresolve", { note: "N1" }],
  ["move-col 3 1", "cards", "move-col", { col: 3, to_col: 1 }],
  ["move-col 4-6 2", "cards", "move-col", { col: 4, count: 3, to_col: 2 }],
  ["insert-col 2", "cards", "insert-col", { col: 2 }],
  ["rm-col 2", "cards", "rm-col", { col: 2 }],
  ["place E1 10 20", "cards", "place", { card: "E1", x: 10, y: 20 }],
  ["placing hand", "cards", "placing", { placing: "hand" }],
  ["placing auto", "cards", "placing", { placing: "auto" }],
];

describe("the command line and the tools say the card verbs alike (T391)", () => {
  const ws = table('board new "Commande" --id commande\nboard new "Suite" --id suite').ws;

  test.each(SAME)("%s", (line, tool, action, args) => {
    const writing = TOOLS[tool];
    const build = writing?.builds[action];
    if (!writing || !build) throw new Error(`no ${tool} ${action}`);
    const said = parseCommand(boardAction(tokenize(line), "commande").command);
    expect(commandFor(ws, writing, build, { ...args, board: "commande" })).toEqual(said);
  });

  test("every verb of the table is offered by a tool, and said by a line above", () => {
    const offered = Object.values(TOOLS).flatMap((writing) => Object.keys(writing.builds));
    expect(offered.sort()).toEqual(Object.keys(VERBS).sort());
    expect([...new Set(SAME.map(([, , action]) => action))].sort()).toEqual(Object.keys(VERBS).sort());
  });

  test("the tools take their builds from the table", () => {
    for (const writing of Object.values(TOOLS))
      for (const [action, build] of Object.entries(writing.builds))
        expect(build).toBe(VERBS[action as keyof typeof VERBS]);
  });
});
