/**
 * The address of a board, and of a card on it: `#/b/BOARD` and `#/b/BOARD/ID`.
 * An element id is unique only within its board, so a card's link carries both.
 */
import { describe, expect, test } from "bun:test";
import { addressOf } from "../../src/cli/address.ts";
import { type BoardId, type ElementId, isBoardId, isElementId } from "../../src/domain/ids.ts";
import { boardLink, cardLink, readLink } from "../../src/domain/links.ts";
import { table } from "../support.ts";

const board = (id: string): BoardId => {
  if (!isBoardId(id)) throw new Error(id);
  return id;
};
const element = (id: string): ElementId => {
  if (!isElementId(id)) throw new Error(id);
  return id;
};

describe("a link to a board or a card", () => {
  test("a board's address, and a card's under it", () => {
    expect(boardLink(board("backlog"))).toBe("#/b/backlog");
    expect(cardLink(board("backlog"), element("T182"))).toBe("#/b/backlog/T182");
  });

  test("read back, it names the board, and the card when there is one", () => {
    expect(readLink("#/b/backlog")).toEqual({ board: board("backlog") });
    expect(readLink("#/b/types-de-boards/S129")).toEqual({
      board: board("types-de-boards"),
      card: element("S129"),
    });
  });

  test("a note's address names it in place of a card: N is no card's prefix (T406, T412)", () => {
    expect(readLink("#/b/backlog/N253")).toEqual({ board: board("backlog"), note: "N253" });
  });

  test("anything else names nothing", () => {
    for (const hash of ["", "#", "#/b/", "#/b/Backlog", "#/b/backlog/t1", "#/b/backlog/T1/x", "#/x/backlog"])
      expect(readLink(hash)).toBeUndefined();
  });
});

describe("the address `sideco url` prints (T378, T393)", () => {
  const board = table(
    'board new "Commande" --id commande\nadd event "Payée" --col 1\nnote "Qui paie ?" --on E1',
  ).board("commande");
  test("a note's, which opens its discussion (T406)", () => {
    expect(addressOf("http://x/w/p", board, "N1", "go")).toBe("http://x/w/p/go/commande/N1");
    expect(() => addressOf("http://x/w/p", board, "N9", "go")).toThrow("no N9 on commande");
  });
  test("a /go/ link, which brings the page already open to it", () => {
    expect(addressOf("http://x/w/p", board, "E1", "go")).toBe("http://x/w/p/go/commande/E1");
    expect(addressOf("http://x/w/p", board, undefined, "go")).toBe("http://x/w/p/go/commande");
  });
  test("the page's own link, from a companion older than /go/", () => {
    expect(addressOf("http://x/w/p", board, "E1", "hash")).toBe("http://x/w/p/#/b/commande/E1");
    expect(addressOf("http://x/w/p", board, undefined, "hash")).toBe("http://x/w/p/#/b/commande");
  });
});
