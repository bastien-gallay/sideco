/** The boards the palette keeps for what is typed (T536). */
import { expect, test } from "bun:test";
import { matchBoards } from "../../src/domain/board-match.ts";

const BOARDS = [
  { id: "backlog", title: "Backlog", workshop: "Kanban" },
  { id: "commande", title: "Passage de commande", workshop: "Event Storming" },
  { id: "cycle", title: "Cycle de dev", workshop: "Flux", folder: "Équipe" },
  { id: "retro", title: "Rétro de décembre", workshop: "Rétrospective" },
];
const ids = (typed: string): string[] => matchBoards(BOARDS, typed).map((board) => board.id);

test("nothing typed keeps every board, in the project's order", () => {
  expect(ids("")).toEqual(["backlog", "commande", "cycle", "retro"]);
  expect(ids("   ")).toEqual(["backlog", "commande", "cycle", "retro"]);
});

test("each word typed is found in the title, the workshop or the id, case and accents aside", () => {
  expect(ids("COMMANDE")).toEqual(["commande"]);
  expect(ids("retro decembre")).toEqual(["retro"]);
  expect(ids("event")).toEqual(["commande"]);
  expect(ids("de flux")).toEqual(["cycle"]);
  expect(ids("nulle part")).toEqual([]);
});

test("a title that starts with what is typed comes first, the others in the project's order", () => {
  expect(ids("c")).toEqual(["cycle", "backlog", "commande", "retro"]);
});

test("a word of the folder finds its boards too (T520)", () => {
  expect(ids("equipe")).toEqual(["cycle"]);
});
