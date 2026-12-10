/**
 * Points of a retro that say the same form a group, with no direction (T456):
 * each card of it plays the same part. The oldest is the one seen, and counts the
 * others. A link between two points is a link again; the links that gathered
 * them before are read as groups when the journal is replayed.
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { type Command, parseCommand } from "../../src/domain/commands.ts";
import type { Recorded } from "../../src/domain/events.ts";
import { kinMark, kinOf } from "../../src/domain/kin.ts";
import { invert } from "../../src/domain/undo.ts";
import { replay } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { T0 } from "../support.ts";

const RETRO = `
board new "Rétro" --format retro --id retro
add point "Trop de réunions" --lane went-badly
add point "Réunions trop longues" --lane went-badly
add point "Pas le temps de coder" --lane went-badly
`;

const batch = (script: string): Command[] => parseBatch(script, "retro").map(parseCommand);

function setup() {
  const hub = new Hub(memoryJournal(), () => new Date(T0));
  const run = (text: string) => hub.dispatch(batch(text), { actor: "human" });
  run(RETRO);
  const board = () => hub.workspace.boards.find((b) => b.id === "retro") ?? hub.workspace.boards[0];
  const mark = (id: string) => {
    const b = board();
    return b ? kinMark(kinOf(b, id)) : undefined;
  };
  return { hub, run, board, mark };
}

describe("a group of points, with no direction", () => {
  test("gathered, the oldest is seen and counts the others, whichever was named first", () => {
    const { run, mark, board } = setup();
    run("gather Q3 Q1 Q2");
    expect([mark("Q1"), mark("Q2"), mark("Q3")]).toEqual(["+2", "↳ Q1", "↳ Q1"]);
    expect(board()?.edges).toEqual([]);
  });

  test("gathering is one gesture: undo takes it back, redo puts it back", () => {
    const { run, mark } = setup();
    run("gather Q1 Q2 Q3");
    run("undo");
    expect([mark("Q1"), mark("Q2")]).toEqual([undefined, undefined]);
    run("redo");
    expect(mark("Q1")).toBe("+2");
  });

  test("a point gathered to one of a group joins the group", () => {
    const { run, mark } = setup();
    run("gather Q1 Q2");
    run("gather Q2 Q3");
    expect([mark("Q1"), mark("Q3")]).toEqual(["+2", "↳ Q1"]);
  });

  test("a point leaves its group; the last one left is no group", () => {
    const { run, mark } = setup();
    run("gather Q1 Q2 Q3");
    run("ungather Q1");
    expect([mark("Q1"), mark("Q2"), mark("Q3")]).toEqual([undefined, "+1", "↳ Q2"]);
    run("ungather Q3");
    expect([mark("Q2"), mark("Q3")]).toEqual([undefined, undefined]);
    run("undo");
    expect(mark("Q2")).toBe("+1");
  });

  test("a link between two points is a link again, and gathers nothing", () => {
    const { run, mark, board } = setup();
    run("link Q1 Q2");
    expect(mark("Q1")).toBeUndefined();
    expect(board()?.edges.map((e) => `${e.src}>${e.dst}`)).toEqual(["Q1>Q2"]);
  });

  test("the links that gathered points before are read as groups when the journal is replayed", () => {
    const { hub } = setup();
    const seq = hub.workspace.seq;
    const at = { ts: T0, actor: "human" as const };
    // As the journal holds them: a link from one point to another, laid before groups.
    const old: Recorded[] = [
      { ...at, seq: seq + 1, event: "EdgeAdded", board: "retro", src: "Q1", dst: "Q2" },
      { ...at, seq: seq + 2, event: "EdgeAdded", board: "retro", src: "Q1", dst: "Q3" },
    ];
    // An older Sideco never said its version (T464).
    const ws = replay([...hub.events.filter((e) => e.event !== "JournalVersioned"), ...old]);
    const board = ws.boards.find((b) => b.id === "retro");
    if (!board) throw new Error("no board");
    expect(board.edges).toEqual([]);
    expect([kinMark(kinOf(board, "Q1")), kinMark(kinOf(board, "Q3"))]).toEqual(["+2", "↳ Q1"]);
  });
});

test("an older journal's link taken off the top of its pile: its undo gives the top back (T674)", () => {
  const { hub } = setup();
  const seq = hub.workspace.seq;
  const at = { ts: T0, actor: "human" as const };
  const old: Recorded[] = [
    { ...at, seq: seq + 1, event: "EdgeAdded", board: "retro", src: "Q1", dst: "Q2" },
    { ...at, seq: seq + 2, event: "EdgeAdded", board: "retro", src: "Q1", dst: "Q3" },
    {
      ...at,
      seq: seq + 3,
      event: "ElementTopped",
      board: "retro",
      id: "Q2",
      group: `g${seq + 1}`,
      was: "Q1",
    },
  ];
  const ws = replay([...hub.events.filter((e) => e.event !== "JournalVersioned"), ...old]);
  const board = ws.boards.find((b) => b.id === "retro");
  if (!board) throw new Error("no board");
  expect(kinOf(board, "Q1").parent).toBe("Q2");
  const back = invert(board, {
    ...at,
    seq: seq + 4,
    event: "EdgeRemoved",
    board: "retro",
    src: "Q1",
    dst: "Q2",
  });
  expect(back?.map((e) => e.event)).toEqual(["ElementGathered", "ElementTopped"]);
});

describe("Claude is told the groups the user makes (T456)", () => {
  test("gathered then taken out: told as it stands, nothing when it is back as it was", () => {
    const hub = new Hub(memoryJournal(), () => new Date(T0));
    const run = (text: string, actor: "agent" | "human") =>
      hub.dispatch(batch(text), { actor, session: actor === "agent" ? "mine" : undefined });
    hub.dispatch([parseCommand({ kind: "session-start" })], { actor: "agent", session: "mine" });
    run(RETRO, "agent");
    hub.changesFor("mine", true);
    run("gather Q1 Q2", "human");
    expect(hub.changesFor("mine", false).text).toContain("~ Q2 gathered with Q1");
    run("ungather Q2", "human");
    expect(hub.changesFor("mine", false).text).not.toContain("gathered");
  });
});
