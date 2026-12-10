import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { fromModel, originLeftOut, toModel } from "../../src/domain/export/model.ts";
import { detailedIn, originOf } from "../../src/domain/origin.ts";
import { findBoard, replay } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { T0 } from "../support.ts";

const CONTEXT = `board new "Contexte" --format c4-context --id ctx
add person "Dev"
add system "Sideco"
add system "Banque"`;

function hub(journal = memoryJournal()): Hub {
  const h = new Hub(journal, () => new Date(T0));
  h.dispatch(parseBatch(CONTEXT, undefined).map(parseCommand), { actor: "agent" });
  return h;
}

const run = (h: Hub, ...commands: unknown[]) => h.dispatch(commands.map(parseCommand), { actor: "agent" });
const ctx = (h: Hub) => board(h, "ctx");
const board = (h: Hub, id: string) => {
  const found = findBoard(h.workspace, id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};
const made = (board: string, origin?: string) => ({
  kind: "create-board",
  board,
  title: board,
  format: "c4-container",
  ...(origin ? { origin } : {}),
});

describe("a board that knows the card it details (S13)", () => {
  test("a board made on a card says it, and the card says the board it opens", () => {
    const h = hub();
    run(h, made("two", "Y1"));
    expect(board(h, "two").origin).toBe("Y1");
    expect(originOf(h.workspace, board(h, "two"))).toEqual({ card: "Y1", board: "ctx", label: "Sideco" });
    expect(detailedIn(h.workspace, "Y1")?.id).toBe("two");
    expect(detailedIn(h.workspace, "Y2")).toBeUndefined();
  });

  test("one for one: a card that opens a board already is refused, with that board's name", () => {
    const h = hub();
    run(h, made("two", "Y1"));
    expect(() => run(h, made("three", "Y1"))).toThrow(/Y1 opens "two" already/);
    run(h, made("three"));
    expect(() => run(h, { kind: "origin", board: "three", card: "Y1" })).toThrow(/Y1 opens "two" already/);
    // A board takes one card: given another, it lets the first go.
    run(h, { kind: "origin", board: "two", card: "Y2" });
    expect(detailedIn(h.workspace, "Y1")).toBeUndefined();
    run(h, { kind: "origin", board: "three", card: "Y1" });
    expect(board(h, "three").origin).toBe("Y1");
  });

  test("refused: a card on no board, a board's own card", () => {
    const h = hub();
    expect(() => run(h, made("two", "Y9"))).toThrow(/no card Y9/);
    expect(() => run(h, { kind: "origin", board: "ctx", card: "Y1" })).toThrow(/its own card/);
  });

  test("cleared, the origin goes; undo brings it back", () => {
    const h = hub();
    run(h, made("two", "Y1"));
    run(h, { kind: "origin", board: "two", card: "" });
    expect(board(h, "two").origin).toBeUndefined();
    run(h, { kind: "undo", board: "two" });
    expect(board(h, "two").origin).toBe("Y1");
  });

  test("the card renumbered, the origin follows its new id", () => {
    const h = hub();
    run(h, made("two", "Y1"));
    run(h, { kind: "renumber", board: "ctx", id: "Y1" });
    const renumbered = board(h, "two").origin ?? "";
    expect(renumbered).toMatch(/^Y\d+$/);
    expect(renumbered).not.toBe("Y1");
    expect(detailedIn(h.workspace, renumbered)?.id).toBe("two");
  });

  test("the card moved to another board keeps its id, and the origin finds it there", () => {
    const h = hub();
    run(h, made("two", "Y1"), {
      kind: "create-board",
      board: "ailleurs",
      title: "Ailleurs",
      format: "c4-context",
    });
    run(h, { kind: "transfer", board: "ctx", ids: ["Y1"], to: "ailleurs" });
    expect(originOf(h.workspace, board(h, "two"))?.board).toBe("ailleurs");
  });

  test("the card removed, the origin stays and says so; back, the link is back", () => {
    const h = hub();
    run(h, made("two", "Y1"));
    run(h, { kind: "remove", board: "ctx", id: "Y1" });
    expect(originOf(h.workspace, board(h, "two"))).toEqual({ card: "Y1" });
    run(h, { kind: "undo", board: "ctx" });
    expect(originOf(h.workspace, board(h, "two"))?.board).toBe("ctx");
  });

  test("retyped, the card keeps its board too: a retype gives the next id of its new letter", () => {
    const h = hub();
    run(h, made("two", "P1"));
    run(h, { kind: "renumber", board: "ctx", id: "P1", type: "system" });
    expect(board(h, "two").origin).toMatch(/^Y\d+$/);
  });

  test("an undo after the card was renumbered gives the board the card under its new id, never a gone one", () => {
    const h = hub();
    run(h, made("two", "Y1"));
    run(h, { kind: "origin", board: "two", card: "Y2" });
    run(h, { kind: "renumber", board: "ctx", id: "Y1" });
    const now = ctx(h).elements.find((e) => e.label === "Sideco")?.id ?? "";
    run(h, { kind: "undo", board: "two" });
    expect(board(h, "two").origin).toBe(now);
  });

  test("an undo that would give a board a card another took meanwhile is refused", () => {
    const h = hub();
    run(h, made("two", "Y1"), made("three"));
    run(h, { kind: "origin", board: "two", card: "Y2" });
    run(h, { kind: "origin", board: "three", card: "Y1" });
    expect(() => run(h, { kind: "undo", board: "two" })).toThrow(/Y1 opens "three" already/);
  });

  test("the journal replayed gives each board its card again", () => {
    const journal = memoryJournal();
    const h = hub(journal);
    run(h, made("two", "Y1"));
    run(h, { kind: "renumber", board: "ctx", id: "Y1" });
    const again = replay(journal.load());
    expect(findBoard(again, "two")?.origin).toBe(board(h, "two").origin);
  });

  test("a board removed lets its card go; brought back while another board took it, refused", () => {
    const h = hub();
    run(h, made("two", "Y1"));
    run(h, { kind: "remove-board", board: "two" });
    expect(detailedIn(h.workspace, "Y1")).toBeUndefined();
    run(h, made("three", "Y1"));
    expect(() => run(h, { kind: "undo", board: "two" })).toThrow(/Y1 opens "three" already/);
  });
});

describe("the card a board details, through export and import (T574)", () => {
  test("the json model keeps it, and import gives it back where the card is free", () => {
    const h = hub();
    run(h, made("detail", "Y1"));
    const model = JSON.parse(JSON.stringify(toModel(board(h, "detail"), "Sideco")));
    expect(model).toMatchObject({ origin: "Y1", originLabel: "Sideco" });
    run(h, { kind: "remove-board", board: "detail" });
    h.dispatch(fromModel(model, "again", h.workspace), { actor: "agent" });
    expect(board(h, "again").origin).toBe("Y1");
  });

  test("a card absent or opening another board already: the board comes in without it, and import says why", () => {
    const h = hub();
    run(h, made("detail", "Y1"));
    const model = JSON.parse(JSON.stringify(toModel(board(h, "detail"), "Sideco")));
    h.dispatch(fromModel(model, "twice", h.workspace), { actor: "agent" });
    expect(board(h, "twice").origin).toBeUndefined();
    expect(originLeftOut(model, "twice", h.workspace)).toContain('Y1 opens "detail" already');
    expect(originLeftOut({ ...model, origin: "Y9" }, "lone", hub().workspace)).toBe(
      "no card Y9 on any board",
    );
    expect(originLeftOut(model, "lone", hub().workspace)).toBeUndefined();
  });

  test("ids repeat from project to project: a card of that id but another name, or a model without it, is not it", () => {
    const model = { ...toModel(board(hub(), "ctx")), origin: "Y1", originLabel: "Paiements" };
    expect(originLeftOut(model, "lone", hub().workspace)).toBe('Y1 is "Sideco" here, not "Paiements"');
    expect(originLeftOut({ ...model, originLabel: undefined }, "lone", hub().workspace)).toBe(
      "the model does not say the name of Y1",
    );
    expect(originLeftOut(model, "lone", undefined)).toBe("read without its project");
    expect(fromModel(model, "lone", hub().workspace)[0]).not.toHaveProperty("origin");
  });
});

describe("a board never holds the card it details (T575)", () => {
  const two = (origin?: string) => ({ ...made("two", origin), format: "c4-context" });

  test("a card moved to the board that details it is refused, and stays", () => {
    const h = hub();
    run(h, two("Y1"));
    expect(() => run(h, { kind: "transfer", board: "ctx", ids: ["Y1"], to: "two" })).toThrow(
      /Y1 cannot move to "two": that board details it/,
    );
    expect(ctx(h).elements.some((e) => e.id === "Y1")).toBe(true);
    run(h, { kind: "transfer", board: "ctx", ids: ["Y2"], to: "two" });
    expect(board(h, "two").elements.some((e) => e.id === "Y2")).toBe(true);
  });

  test("an undo that would bring it back there is refused", () => {
    const h = hub();
    run(h, two());
    run(h, { kind: "transfer", board: "ctx", ids: ["Y1"], to: "two" });
    run(h, { kind: "transfer", board: "two", ids: ["Y1"], to: "ctx" });
    // The human says it, so that the agent's undo is still its move.
    h.dispatch([parseCommand({ kind: "origin", board: "two", card: "Y1" })], { actor: "human" });
    expect(() => run(h, { kind: "undo", board: "two" })).toThrow(/two" details Y1 now/);
    expect(board(h, "two").elements.some((e) => e.id === "Y1")).toBe(false);
  });

  test("read once the whole undo is played: a card back with its origin let go in the same step goes", () => {
    const h = hub();
    run(h, two());
    run(h, { kind: "transfer", board: "ctx", ids: ["Y1"], to: "two" });
    // One gesture: the card leaves two, then two details it; its undo lets the origin go and brings the card back.
    h.dispatch(
      [
        { kind: "transfer", board: "two", ids: ["Y1"], to: "ctx" },
        { kind: "origin", board: "two", card: "Y1" },
      ].map(parseCommand),
      { actor: "agent", together: true },
    );
    run(h, { kind: "undo", board: "two" });
    expect(board(h, "two").origin).toBeUndefined();
    expect(board(h, "two").elements.some((e) => e.id === "Y1")).toBe(true);
  });

  test("an undo that would make a board detail a card it holds is refused", () => {
    const h = hub();
    run(h, two("Y1"));
    h.dispatch([parseCommand({ kind: "origin", board: "two", card: "" })], { actor: "human" });
    run(h, { kind: "transfer", board: "ctx", ids: ["Y1"], to: "two" });
    expect(() => h.dispatch([parseCommand({ kind: "undo", board: "two" })], { actor: "human" })).toThrow(
      /two" details Y1 now/,
    );
  });
});
