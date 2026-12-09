/**
 * Every open thread of a board closed at once (T618, Bastien in N800): an
 * archive keeps notes no one will answer. `sideco resolve --all` and the page's
 * button send one command; one Undo opens them all again.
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
  const run = (text: string, actor: Actor = "human") =>
    hub.dispatch(batch(text), { actor, session: actor === "agent" ? "mine" : undefined });
  run(KANBAN, "agent");
  run('note "Un"\nnote "Deux"\nreply N2 "Oui"\nnote "Trois"\nresolve N4', "agent");
  const board = () => hub.workspace.boards.find((b) => b.id === "sprint");
  const closed = () =>
    board()
      ?.notes.filter((n) => n.resolved)
      .map((n) => n.id) ?? [];
  return { run, board, closed };
}

describe("resolve --all", () => {
  test("closes every open thread of the board, replies and all, in one gesture", () => {
    const { run, closed } = setup();
    const { events } = run("resolve --all");
    expect(closed()).toEqual(["N1", "N2", "N3", "N4"]);
    // The thread closed already says nothing again.
    expect(events.map((e) => ("id" in e ? e.id : undefined))).toEqual(["N1", "N2"]);
  });

  test("one Undo opens them all again, and the thread closed before stays closed", () => {
    const { run, board, closed } = setup();
    run("resolve --all");
    expect(board()?.trails.human?.undo.at(-1)?.name).toBe("resolve N1 N2");
    run("undo");
    expect(closed()).toEqual(["N4"]);
  });

  test("keeps its name through an undo and a redo, and names a long one by its first ids", () => {
    const { run, board } = setup();
    run('note "Cinq"\nnote "Six"\nnote "Sept"', "agent");
    run("resolve --all");
    const name = () => board()?.trails.human?.undo.at(-1)?.name;
    expect(name()).toBe("resolve N1 N2 N5 +2");
    run("undo");
    run("redo");
    run("undo");
    run("redo");
    expect(name()).toBe("resolve N1 N2 N5 +2");
  });

  test("changes nothing on a board with no open thread", () => {
    const { run } = setup();
    run("resolve --all");
    expect(run("resolve --all").events).toEqual([]);
  });

  test("takes a note id or --all, not both, and not neither", () => {
    expect(() => batch("resolve N1 --all")).toThrow("resolve takes a note id or --all, not both");
    expect(() => batch("resolve")).toThrow("a note id");
  });

  test("is the same command from a tool: all, and no note", () => {
    expect(parseCommand({ kind: "resolve-all", board: "sprint" })).toEqual({
      kind: "resolve-all",
      board: "sprint",
    });
  });
});
