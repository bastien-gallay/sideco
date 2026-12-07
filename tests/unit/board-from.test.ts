import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { boardFrom } from "../../src/domain/board-from.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { T0 } from "../support.ts";

const SPRINT = `board new "Sprint" --format kanban --id sprint
add story "Paiement" --lane todo --detail "Le sujet."
add task "Carte" --lane doing --from S1
add task "Virement" --lane todo --from S1
add task "Autre" --lane todo
link T1 T2 "puis"`;

function hub(): Hub {
  const h = new Hub(memoryJournal(), () => new Date(T0));
  h.dispatch(parseBatch(SPRINT, undefined).map(parseCommand), { actor: "agent" });
  return h;
}

const ids = (h: Hub, board: string) => findBoard(h.workspace, board)?.elements.map((e) => e.id);
const sprint = (h: Hub) => {
  const board = findBoard(h.workspace, "sprint");
  if (!board) throw new Error("no sprint");
  return board;
};

describe("a new board from the cards chosen (T366)", () => {
  test("the board, of the same workshop, takes the cards under their ids, their links and lanes with them", () => {
    const h = hub();
    h.dispatch(boardFrom(h.workspace, sprint(h), ["S1", "T1", "T2"], "Paiement").commands, {
      actor: "human",
      together: true,
    });
    const made = findBoard(h.workspace, "paiement");
    expect(made?.format).toBe("kanban");
    expect(made?.title).toBe("Paiement");
    expect(made?.elements.map((e) => [e.id, e.lane])).toEqual([
      ["S1", "todo"],
      ["T1", "doing"],
      ["T2", "todo"],
    ]);
    expect(made?.edges.some((e) => e.src === "T1" && e.dst === "T2" && e.label === "puis")).toBe(true);
    expect(ids(h, "sprint")).toEqual(["T3"]);
  });

  test("its id is free: a board of that name already there, the next number", () => {
    const h = hub();
    h.dispatch(parseBatch('board new "Paiement" --format flow --id paiement', undefined).map(parseCommand), {
      actor: "agent",
    });
    const { commands } = boardFrom(h.workspace, sprint(h), ["T3"], "Paiement");
    expect(commands[0]).toEqual({
      kind: "create-board",
      board: "paiement-2",
      title: "Paiement",
      format: "kanban",
    });
  });

  test("one undo, on either board, takes the cards home and the new board away; one redo makes it again", () => {
    for (const where of ["sprint", "paiement"]) {
      const h = hub();
      h.dispatch(boardFrom(h.workspace, sprint(h), ["S1", "T1"], "Paiement").commands, {
        actor: "human",
        together: true,
      });
      h.dispatch([{ kind: "undo", board: where }], { actor: "human" });
      expect(ids(h, "sprint")).toEqual(["S1", "T1", "T2", "T3"]);
      expect(findBoard(h.workspace, "paiement")).toBeUndefined();
      h.dispatch([{ kind: "redo", board: where }], { actor: "human" });
      expect(ids(h, "paiement")).toEqual(["S1", "T1"]);
      expect(ids(h, "sprint")).toEqual(["T2", "T3"]);
    }
  });

  test("the new board holding what the gesture did not bring, the undo is refused, nothing taken away", () => {
    const h = hub();
    h.dispatch(boardFrom(h.workspace, sprint(h), ["S1", "T1"], "Paiement").commands, {
      actor: "human",
      together: true,
    });
    h.dispatch(
      parseBatch('add task "Ajoutée" --lane todo\nnote "À voir" --on S1', "paiement").map(parseCommand),
      {
        actor: "agent",
      },
    );
    expect(() => h.dispatch([{ kind: "undo", board: "sprint" }], { actor: "human" })).toThrow(
      "the board would go with T4",
    );
    expect(ids(h, "paiement")).toEqual(["S1", "T1", "T4"]);
    expect(ids(h, "sprint")).toEqual(["T2", "T3"]);
  });

  test("a board made with cards added to it, as the sample board, is still no board to undo away", () => {
    const h = hub();
    const made = parseBatch('board new "Café" --format flow --id cafe\nadd action "Commander"', undefined);
    h.dispatch(made.map(parseCommand), { actor: "human", together: true });
    h.dispatch([{ kind: "undo", board: "cafe" }], { actor: "human" });
    expect(findBoard(h.workspace, "cafe")).toBeDefined();
  });

  test("a board made on its own is still no gesture to take back", () => {
    const h = hub();
    h.dispatch([{ kind: "create-board", board: "seul", title: "Seul", format: "kanban" }], {
      actor: "human",
    });
    expect(() => h.dispatch([{ kind: "undo", board: "seul" }], { actor: "human" })).toThrow(
      "nothing to undo",
    );
  });
});
