/**
 * A gesture on the notes is taken back like any other (T453): a note or a reply
 * added, a thread closed or opened again, and T448's "open again, then answer"
 * in one step. Each author takes back their own; the journal keeps it all.
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { type Command, parseCommand } from "../../src/domain/commands.ts";
import type { Actor } from "../../src/domain/events.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { KANBAN, T0 } from "../support.ts";

const batch = (script: string): Command[] => parseBatch(script, "sprint").map(parseCommand);

function setup() {
  const hub = new Hub(memoryJournal(), () => new Date(T0));
  hub.dispatch([parseCommand({ kind: "session-start" })], { actor: "agent", session: "mine" });
  const run = (text: string, actor: Actor = "human", together = false) =>
    hub.dispatch(batch(text), { actor, session: actor === "agent" ? "mine" : undefined, together });
  run(KANBAN, "agent");
  const board = () => hub.workspace.boards.find((b) => b.id === "sprint");
  const notes = () => board()?.notes.map((n) => `${n.id}${n.resolved ? " closed" : ""}: ${n.text}`) ?? [];
  const next = (way: "undo" | "redo", actor: Actor = "human") => board()?.trails[actor]?.[way].at(-1)?.name;
  return { hub, run, notes, next };
}

describe("taking back a gesture on the notes", () => {
  test("a note added goes, and comes back under its id, with its words", () => {
    const { run, notes, next } = setup();
    run('note "Qui publie ?" --on T4');
    expect(next("undo")).toBe('note "Qui publie ?" --on T4');
    run("undo");
    expect(notes()).toEqual([]);
    run("redo");
    expect(notes()).toEqual(["N1: Qui publie ?"]);
  });

  test("a reply goes from its thread, the thread stays", () => {
    const { run, notes, next } = setup();
    run('note "Qui publie ?" --on T4', "agent");
    run('reply N1 "Moi"');
    expect(next("undo")).toBe('reply N1 "Moi"');
    run("undo");
    expect(notes()).toEqual(["N1: Qui publie ?"]);
  });

  test("a thread closed opens again, and one opened again closes", () => {
    const { run, notes } = setup();
    run('note "Qui publie ?" --on T4', "agent");
    run("resolve N1");
    run("undo");
    expect(notes()).toEqual(["N1: Qui publie ?"]);
    run("redo");
    expect(notes()).toEqual(["N1 closed: Qui publie ?"]);
    run("unresolve N1");
    run("undo");
    expect(notes()).toEqual(["N1 closed: Qui publie ?"]);
  });

  test("an answer to a closed thread, sent with its opening, is taken back in one step (T448)", () => {
    const { run, notes } = setup();
    run('note "Qui publie ?" --on T4', "agent");
    run("resolve N1", "agent");
    run('unresolve N1\nreply N1 "Non, attends"', "human", true);
    run("undo");
    expect(notes()).toEqual(["N1 closed: Qui publie ?"]);
    run("redo");
    expect(notes()).toEqual(["N1: Qui publie ?", "N2: Non, attends"]);
  });

  test("each author takes back their own: a note Claude answered since stays", () => {
    const { run, notes, hub } = setup();
    run('note "Qui publie ?" --on T4');
    run('reply N1 "Toi"', "agent");
    // Claude's reply is its own gesture: the human cannot take it back.
    expect(() => run("undo")).toThrow("changed since by Claude");
    expect(notes()).toEqual(["N1: Qui publie ?", "N2: Toi"]);
    expect(hub.events.at(-1)?.event).toBe("UndoRefused");
  });

  test("Claude is told the note taken back, and nothing of one taken back before it looked", () => {
    const { run, hub } = setup();
    hub.changesFor("mine", true);
    run('note "Brouillon" --on T4');
    run("undo");
    expect(hub.changesFor("mine", true).text).toBe("");
    run('note "Qui publie ?" --on T4');
    expect(hub.changesFor("mine", true).text).toContain("Qui publie ?");
    run("undo");
    expect(hub.changesFor("mine", true).text).toContain("N2 taken back");
  });
});
