/** A card cited by #ID that a board removed: a struck-through link to that board, saying so (T402). */
import { describe, expect, test } from "bun:test";
import { noteGoneFrom, retiredFrom } from "../../src/domain/choose-board.ts";
import type { BoardId, ElementId } from "../../src/domain/ids.ts";
import { citedLink } from "../../src/web/markdown.ts";
import { table } from "../support.ts";

const TWO = `
board new "Archive" --format kanban --id archive
board new "Sprint" --format kanban --id sprint
add task "Écrire"
add task "Relire"
add task "Publier"
`;

describe("the board a card was removed from (T402)", () => {
  test("a card removed is retired from its board; one held, or never seen, from none", () => {
    const t = table(TWO);
    t.script("rm T1", "agent", "sprint");
    expect(retiredFrom(t.ws, "T1")).toBe("sprint");
    expect(retiredFrom(t.ws, "T2")).toBeUndefined();
    expect(retiredFrom(t.ws, "T9")).toBeUndefined();
  });

  test("a card moved to another board is held there, not removed", () => {
    const t = table(TWO);
    t.script("move T2 --to-board archive", "agent", "sprint");
    expect(retiredFrom(t.ws, "T2")).toBeUndefined();
  });

  test("a card brought back by an undo is held again", () => {
    const t = table(TWO);
    t.script("rm T3", "agent", "sprint");
    t.script("undo", "agent", "sprint");
    expect(retiredFrom(t.ws, "T3")).toBeUndefined();
  });
});

describe("the link of a card cited by #ID (T402)", () => {
  const id = "T12" as ElementId;
  const board = "backlog" as BoardId;

  test("a card held: a link to it", () => {
    expect(citedLink(id, { board })).toEqual({ href: "#/b/backlog/T12", class: "card-link" });
  });

  test("a card removed: struck through, to its board, the reason in its bubble and for the ear", () => {
    expect(citedLink(id, { board, removed: "T12 was removed from backlog" })).toEqual({
      href: "#/b/backlog",
      class: "card-link is-removed",
      title: "T12 was removed from backlog",
    });
  });
});

describe("a note cited by #N (T432)", () => {
  test("held by its board; once that board is removed, gone from it; never seen, from none", () => {
    const t = table(TWO);
    t.script('note "Qui relit ?" --on T2', "agent", "sprint");
    expect(noteGoneFrom(t.ws, "N1")).toBeUndefined();
    t.script("board rm sprint", "agent", "sprint");
    expect(noteGoneFrom(t.ws, "N1")).toBe("sprint");
    expect(noteGoneFrom(t.ws, "N9")).toBeUndefined();
  });

  test("its link leads to the note on its board, as a card's does", () => {
    expect(citedLink("N1", { board: "sprint" as BoardId })).toEqual({
      href: "#/b/sprint/N1",
      class: "card-link",
    });
  });
});
