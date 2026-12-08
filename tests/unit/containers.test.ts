import { describe, expect, test } from "bun:test";
import { parseCommand } from "../../src/domain/commands.ts";
import { levelTwo } from "../../src/domain/level-two.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { containersGesture, containersMade } from "../../src/web/containers.ts";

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

const made = (hub: Hub, system = "Y1") => {
  const gesture = containersGesture(hub.workspace, ctx(hub), system, "fr");
  const two = gesture && containersMade(hub.workspace, gesture);
  if (!two) throw new Error("nothing made");
  hub.dispatch(two.commands, { actor: "human", together: true });
  return two.board;
};

describe("the gesture that makes or opens a system's containers (T569)", () => {
  test("a system that opens no board makes them with what board new --from sends, titled by its name", () => {
    const hub = context();
    const gesture = containersGesture(hub.workspace, ctx(hub), "Y1", "fr");
    expect(gesture).toEqual({
      label: "Créer ses conteneurs",
      context: "ctx",
      system: "Y1",
      title: "Conteneurs de Banque",
    });
    const sent = gesture && containersMade(hub.workspace, gesture);
    expect(sent).toEqual(levelTwo(hub.workspace, ctx(hub), "Conteneurs de Banque", "Y1"));
    const board = made(hub);
    expect(findBoard(hub.workspace, board)?.origin).toBe("Y1");
    expect(findBoard(hub.workspace, board)?.elements.map((e) => e.label)).toEqual(["Dev", "Banque"]);
  });

  test("made, the same gesture opens that board", () => {
    const hub = context();
    const board = made(hub);
    expect(containersGesture(hub.workspace, ctx(hub), "Y1", "en")).toMatchObject({
      label: "Open its containers",
      opens: board,
    });
  });

  test("two systems of one name each get a board of their own, under a free id", () => {
    const hub = context();
    hub.dispatch([parseCommand({ kind: "add", board: "ctx", type: "system", label: "Banque" })], {
      actor: "human",
    });
    const [one, two] = [made(hub, "Y1"), made(hub, "Y2")];
    expect(one).not.toBe(two);
    expect(findBoard(hub.workspace, two)?.origin).toBe("Y2");
  });

  test("no gesture on a person, nor off a c4-context", () => {
    const hub = context();
    expect(containersGesture(hub.workspace, ctx(hub), "P1", "fr")).toBeUndefined();
    const other = { ...ctx(hub), format: "flow" };
    expect(containersGesture(hub.workspace, other, "Y1", "fr")).toBeUndefined();
  });
});
