/**
 * The page tells the companion where the human is writing (T449): the agent is
 * told it, does not close a thread under their words, and is warned before it
 * changes a card they are writing on. Nothing of it enters the journal.
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { type Command, parseCommand } from "../../src/domain/commands.ts";
import type { Actor } from "../../src/domain/events.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { Typing, WRITING_MS, writingOf } from "../../src/server/typing.ts";
import { KANBAN, T0 } from "../support.ts";

const batch = (script: string): Command[] => parseBatch(script, "sprint").map(parseCommand);

function setup(): { hub: Hub; run: (script: string, actor?: Actor) => ReturnType<Hub["dispatch"]> } {
  const hub = new Hub(memoryJournal(), () => new Date(T0));
  const run = (text: string, actor: Actor = "agent") => hub.dispatch(batch(text), { actor, session: "mine" });
  hub.dispatch([parseCommand({ kind: "session-start" })], { actor: "agent", session: "mine" });
  run(KANBAN);
  run('note "Qui publie ?" --on T4');
  run('reply N1 "Moi"', "human");
  return { hub, run };
}

describe("where the human is writing, as the companion holds it", () => {
  test("the agent cannot close a thread the human is replying in; told so, it can once they are done", () => {
    const { hub, run } = setup();
    hub.typing.set("tab", { board: "sprint", what: "reply", on: "N1" });
    const seq = hub.workspace.seq;
    // Resolved by a reply's id, the thread is the same.
    expect(() => run("resolve N2")).toThrow("the human is writing a reply on N1");
    expect(hub.workspace.seq).toBe(seq);
    // The human closes their own thread as they like.
    hub.typing.set("tab", undefined);
    run("resolve N1");
    expect(hub.workspace.seq).toBe(seq + 1);
  });

  test("a change to a card the human is writing on goes through, with a warning", () => {
    const { hub, run } = setup();
    hub.typing.set("tab", { board: "sprint", what: "detail", on: "T4" });
    const done = run('detail T4 "Le 12"\nrename T3 "Tester"');
    expect(done.warnings).toEqual([
      "the human is writing the detail of T4 in the page: they may write over this",
    ]);
    expect(hub.workspace.boards[0]?.elements.find((e) => e.id === "T4")?.detail).toBe("Le 12");
  });

  test("sideco changes says it, and nothing of it is in the journal", () => {
    const { hub } = setup();
    hub.changesFor("mine", true);
    const seq = hub.workspace.seq;
    hub.typing.set("tab", { board: "sprint", what: "reply", on: "N1" });
    const told = hub.changesFor("mine", true);
    expect(told.writing).toBe("the human is writing: a reply on N1 (board sprint)");
    // No news: what wakes the agent stays quiet while the human types.
    expect(told.text).toBe("");
    expect(hub.workspace.seq).toBe(seq);
    expect(hub.events.length).toBe(seq);
  });

  test("a note being written on a card or a link is said so, and holds nothing of the card back (T552)", () => {
    const { hub, run } = setup();
    hub.typing.set("tab", { board: "sprint", what: "note", on: "T4" });
    hub.typing.set("other", { board: "sprint", what: "note", on: "T1>T2" });
    expect(hub.typing.line()).toBe(
      "the human is writing: a note on T4 (board sprint), a note on T1>T2 (board sprint)",
    );
    // Not a title: no warning, the card is Claude's to change meanwhile.
    expect(run('rename T4 "Publier"').warnings ?? []).toEqual([]);
  });

  test("words left alone stop counting as writing", () => {
    let now = 0;
    const typing = new Typing(() => now);
    typing.set("tab", { board: "sprint", what: "note" });
    typing.set("other", { board: "sprint", what: "title", on: "T1" });
    expect(typing.current()).toHaveLength(2);
    now = WRITING_MS + 1;
    expect(typing.current()).toEqual([]);
  });

  test("what the page sends is checked", () => {
    expect(writingOf({ board: "sprint", what: "reply", on: "N1" })).toEqual({
      board: "sprint",
      what: "reply",
      on: "N1",
    });
    expect(writingOf({ board: "sprint", what: "shout" })).toBeUndefined();
    expect(writingOf({ what: "note" })).toBeUndefined();
  });
});
