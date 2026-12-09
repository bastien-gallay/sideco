/**
 * Each session takes back its own gestures (T610): two agents on one project,
 * one session each, never undo or redo what the other did.
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { said } from "../../src/domain/take-back.ts";
import { findBoard, findElement } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { T0 } from "../support.ts";

const UNDO = { kind: "undo", board: "b" } as const;
const UI = { actor: "agent", session: "ui" } as const;

function setup() {
  const hub = new Hub(memoryJournal(), () => new Date(T0));
  const run = (text: string, session: string) =>
    hub.dispatch(parseBatch(text, "b").map(parseCommand), { actor: "agent", session });
  run('board new "B" --format kanban --id b\nadd task "Un" --lane todo\nadd task "Deux" --lane todo', "hq");
  const label = (id: string) => {
    const board = findBoard(hub.workspace, "b");
    return board && findElement(board, id)?.label;
  };
  return { hub, run, label };
}

describe("undo, session by session (T610)", () => {
  test("a session's undo proposes and takes back its own last gesture, not another session's later one", () => {
    const { hub, run, label } = setup();
    run('rename T1 "Un, par ui"', "ui");
    run('rename T2 "Deux, par hq"', "hq");
    // ui's last gesture is the rename of T1, though hq wrote after it.
    expect(said(hub.workspace, UNDO, UI, true)).toContain("rename T1");
    hub.dispatch([UNDO], UI);
    expect(label("T1")).toBe("Un");
    expect(label("T2")).toBe("Deux, par hq");
  });

  test("a session with nothing of its own to take back is refused, and the other's gesture stays", () => {
    const { hub, run, label } = setup();
    run('rename T2 "Deux, par hq"', "hq");
    expect(() => said(hub.workspace, UNDO, UI, true)).toThrow('nothing to undo on "b"');
    expect(() => hub.dispatch([UNDO], UI)).toThrow('nothing to undo on "b"');
    expect(label("T2")).toBe("Deux, par hq");
  });

  test("a session's redo puts back its own gesture, after the other session wrote", () => {
    const { hub, run, label } = setup();
    run('rename T1 "Un, par ui"', "ui");
    hub.dispatch([UNDO], UI);
    run('rename T2 "Deux, par hq"', "hq");
    hub.dispatch([{ kind: "redo", board: "b" }], UI);
    expect(label("T1")).toBe("Un, par ui");
    expect(label("T2")).toBe("Deux, par hq");
  });

  test("a gesture another session changed since is refused, and says it was another session", () => {
    const { hub, run } = setup();
    run('rename T1 "Un, par ui"', "ui");
    run('rename T1 "Un, par hq"', "hq");
    expect(said(hub.workspace, UNDO, UI, true)).toContain("changed since by Claude in another session");
  });

  test("a session the MCP relay made up stays on the agent's trail: a relay started again takes it back", () => {
    const { hub, run, label } = setup();
    run('rename T1 "Un, par un client"', "mcp-1a2b3c4d");
    hub.dispatch([UNDO], { actor: "agent", session: "mcp-9f8e7d6c" });
    expect(label("T1")).toBe("Un");
  });
});
