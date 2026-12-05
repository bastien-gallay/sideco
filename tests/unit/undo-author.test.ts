/**
 * Each person undoes their own gestures (T471): through the public host, undo
 * and redo take back the last gesture of the same author; here, the last one
 * with none, the owner's. Another's later change on the same card is never
 * overwritten: the undo is refused and names who changed it, as with the agent.
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { findBoard, findElement } from "../../src/domain/workspace.ts";
import { BatchError, Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { ORDERING, T0 } from "../support.ts";

const ANNE = "anne@example.org";
const BOB = "bob@example.org";

function setup() {
  const hub = new Hub(memoryJournal(), () => new Date(T0));
  const run = (text: string, author?: string, actor: "human" | "agent" = "human") =>
    hub.dispatch(parseBatch(text, "commande").map(parseCommand), { actor, author });
  run(ORDERING, undefined, "agent");
  const label = (id: string) => {
    const board = findBoard(hub.workspace, "commande");
    return board && findElement(board, id)?.label;
  };
  return { hub, run, label };
}

describe("undoing one's own gestures (T471)", () => {
  test("two guests, turn by turn: each undo takes back its own author's gesture", () => {
    const { run, label } = setup();
    run('rename C1 "Anne 1"', ANNE);
    run('rename P1 "Bob 1"', BOB);
    run('rename E1 "Anne 2"', ANNE);
    run("undo", BOB);
    expect([label("P1"), label("E1")]).toEqual(["Client", "Anne 2"]);
    run("undo", ANNE);
    expect(label("E1")).toBe("Commande passée");
    run("undo", ANNE);
    expect(label("C1")).toBe("Passer commande");
    run("redo", ANNE);
    expect(label("C1")).toBe("Anne 1");
    expect(() => run("undo", BOB)).toThrow(BatchError);
  });

  test("here, undo takes back the owner's gesture, never a guest's", () => {
    const { run, label } = setup();
    run('rename C1 "Propriétaire"');
    run('rename P1 "Anne"', ANNE);
    run("undo");
    expect([label("C1"), label("P1")]).toEqual(["Passer commande", "Anne"]);
    expect(() => run("undo")).toThrow("nothing to undo");
  });

  test("a guest's undo over another's later change on the card is refused, and names them", () => {
    const { run, label } = setup();
    run('rename C1 "Anne"', ANNE);
    run('rename C1 "Bob"', BOB);
    expect(() => run("undo", ANNE)).toThrow(`changed since by ${BOB}`);
    expect(label("C1")).toBe("Bob");
  });

  test("the agent's undo is untouched by the guests", () => {
    const { run, label } = setup();
    run('rename C1 "Anne"', ANNE);
    run("undo", undefined, "agent");
    expect(label("C1")).toBe("Anne");
  });
});
