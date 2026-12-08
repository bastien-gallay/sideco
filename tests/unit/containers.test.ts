import { describe, expect, test } from "bun:test";
import { parseCommand } from "../../src/domain/commands.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { containersGesture } from "../../src/web/containers.ts";

function context(): Hub {
  const hub = new Hub(memoryJournal(), () => new Date(0));
  hub.dispatch(
    [
      parseCommand({ kind: "create-board", board: "ctx", title: "Contexte", format: "c4-context" }),
      parseCommand({ kind: "add", board: "ctx", type: "person", label: "Dev" }),
      parseCommand({ kind: "add", board: "ctx", type: "system", label: "Banque" }),
    ],
    { actor: "human" },
  );
  return hub;
}
function ctx(hub: Hub) {
  const board = findBoard(hub.workspace, "ctx");
  if (!board) throw new Error("no ctx");
  return board;
}

describe("the gesture that makes or opens a system's containers (T569)", () => {
  test("a system that opens no board makes its containers, as board new --from does, titled by its name", () => {
    const hub = context();
    const made = containersGesture(hub.workspace, ctx(hub), "Y1", "fr");
    expect(made?.label).toBe("Créer ses conteneurs");
    expect(made?.commands[0]).toMatchObject({
      kind: "create-board",
      title: "Conteneurs de Banque",
      origin: "Y1",
    });
    hub.dispatch(made?.commands ?? [], { actor: "human", together: true });
    expect(findBoard(hub.workspace, made?.board ?? "")?.origin).toBe("Y1");
  });

  test("made, the same gesture opens that board and sends nothing", () => {
    const hub = context();
    const made = containersGesture(hub.workspace, ctx(hub), "Y1", "en");
    hub.dispatch(made?.commands ?? [], { actor: "human", together: true });
    expect(containersGesture(hub.workspace, ctx(hub), "Y1", "en")).toEqual({
      label: "Open its containers",
      board: made?.board ?? "",
      commands: [],
    });
  });

  test("no gesture on a person, nor off a c4-context", () => {
    const hub = context();
    expect(containersGesture(hub.workspace, ctx(hub), "P1", "fr")).toBeUndefined();
    const other = { ...ctx(hub), format: "flow" };
    expect(containersGesture(hub.workspace, other, "Y1", "fr")).toBeUndefined();
  });
});
