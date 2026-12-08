import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { LIMITS } from "../../src/domain/command-fields.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { levelTwo } from "../../src/domain/level-two.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { T0 } from "../support.ts";

const CONTEXT = `board new "Contexte" --format c4-context --id ctx
add person "Développeur" --detail "Modélise avec Claude."
add system "Sideco" --detail "Un compagnon par machine."
add external "Claude Code"
add external "GitHub"
link P1 X1 "travaille avec"
link X1 Y1 "lit et écrit"
link Y1 X2 "publie"`;

const back = (id: string) => `http://127.0.0.1:4747/w/p/go/ctx/${id}`;

function hub(batch = CONTEXT): Hub {
  const h = new Hub(memoryJournal(), () => new Date(T0));
  h.dispatch(parseBatch(batch, undefined).map(parseCommand), { actor: "agent" });
  return h;
}

const ctx = (h: Hub) => {
  const board = findBoard(h.workspace, "ctx");
  if (!board) throw new Error("no ctx");
  return board;
};

function made(h: Hub, system?: string) {
  const two = levelTwo(h.workspace, ctx(h), "Conteneurs", system, back);
  h.dispatch(two.commands, { actor: "agent", together: true });
  const board = findBoard(h.workspace, two.board);
  if (!board) throw new Error("no level 2");
  return { two, board };
}

describe("a container diagram from a context (S8)", () => {
  test("every card and link is copied, under new ids, onto a c4-container board; the context stays", () => {
    const h = hub();
    const { two, board } = made(h);
    expect(board.format).toBe("c4-container");
    expect(board.title).toBe("Conteneurs");
    expect(board.elements.map((e) => [e.type, e.label])).toEqual([
      ["person", "Développeur"],
      ["system", "Sideco"],
      ["external", "Claude Code"],
      ["external", "GitHub"],
    ]);
    expect(board.elements.some((e) => ctx(h).elements.some((c) => c.id === e.id))).toBe(false);
    const by = new Map(board.elements.map((e) => [e.label, e.id]));
    expect(board.edges.map((e) => [e.src, e.dst, e.label])).toEqual([
      [by.get("Développeur"), by.get("Claude Code"), "travaille avec"],
      [by.get("Claude Code"), by.get("Sideco"), "lit et écrit"],
      [by.get("Sideco"), by.get("GitHub"), "publie"],
    ]);
    expect(ctx(h).elements).toHaveLength(4);
    expect(two.system).toBe("Y1");
  });

  test("the system detailed keeps its detail and points back at level 1; the others keep theirs", () => {
    const h = hub();
    const { board } = made(h);
    const system = board.elements.find((e) => e.type === "system");
    expect(system?.detail).toBe(`Un compagnon par machine.\n\n[↑ ctx · Y1](${back("Y1")})`);
    expect(board.elements.find((e) => e.type === "person")?.detail).toBe("Modélise avec Claude.");
  });

  test("a long detail is clipped, never the address back", () => {
    const h = hub();
    h.dispatch(
      [parseCommand({ kind: "annotate", board: "ctx", id: "Y1", detail: "x".repeat(LIMITS.detail) })],
      {
        actor: "agent",
      },
    );
    const detail = made(h).board.elements.find((e) => e.type === "system")?.detail ?? "";
    expect(detail.length).toBeLessThanOrEqual(LIMITS.detail);
    expect(detail).toEndWith(`(${back("Y1")})`);
  });

  test("a detail cut where an emoji stands keeps it whole or leaves it out", () => {
    const h = hub();
    h.dispatch([parseCommand({ kind: "annotate", board: "ctx", id: "Y1", detail: "🚀".repeat(1000) })], {
      actor: "agent",
    });
    const detail = made(h).board.elements.find((e) => e.type === "system")?.detail ?? "";
    expect(detail.length).toBeLessThanOrEqual(LIMITS.detail);
    expect(detail.split("\n\n")[0]).toMatch(/^(🚀)+$/u);
  });

  test("a copy's detailOf names a card copied, by its id: else it is refused, never lost", () => {
    const h = hub();
    h.dispatch([parseCommand({ kind: "create-board", board: "two", title: "Two", format: "c4-container" })], {
      actor: "agent",
    });
    const copy = (id: string) =>
      parseCommand({ kind: "copy", board: "ctx", ids: ["P1"], to: "two", detailOf: { id, detail: "d" } });
    expect(() => copy("@dev")).toThrow();
    expect(() => h.dispatch([copy("Y1")], { actor: "agent" })).toThrow(/not among the cards copied/);
    expect(findBoard(h.workspace, "two")?.elements).toEqual([]);
  });

  test("with several systems the one detailed is named; unnamed, the error lists them", () => {
    const h = hub(`${CONTEXT}\nadd system "Banque"`);
    expect(() => levelTwo(h.workspace, ctx(h), "Conteneurs", undefined, back)).toThrow(/Y1, Y2/);
    const { two, board } = made(h, "Y2");
    expect(two.system).toBe("Y2");
    const banque = board.elements.find((e) => e.label === "Banque");
    expect(banque?.detail).toContain(back("Y2"));
    expect(board.elements.find((e) => e.label === "Sideco")?.detail).toBe("Un compagnon par machine.");
  });

  test("refused: a board that is not a context, a card that is not a system, a context with none", () => {
    const h = hub(`${CONTEXT}\nboard new "Flux" --format flow --id flux\nadd step "Un"`);
    const flux = findBoard(h.workspace, "flux");
    if (!flux) throw new Error("no flux");
    expect(() => levelTwo(h.workspace, flux, "X", undefined, back)).toThrow(/c4-context/);
    expect(() => levelTwo(h.workspace, ctx(h), "X", "P1", back)).toThrow(/not a system/);
    const empty = hub('board new "Vide" --format c4-context --id ctx\nadd person "Seul"');
    expect(() => levelTwo(empty.workspace, ctx(empty), "X", undefined, back)).toThrow(/no system/);
  });

  test("one undo takes back every card copied; the board, empty, stays for board rm, as one made by hand", () => {
    const h = hub();
    const { two } = made(h);
    h.dispatch([{ kind: "undo", board: two.board }], { actor: "agent" });
    expect(findBoard(h.workspace, two.board)?.elements).toEqual([]);
    expect(ctx(h).elements).toHaveLength(4);
  });
});
