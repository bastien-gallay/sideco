/**
 * The journal says once from which point a link is a link (T464): before it, an older
 * Sideco's link from a story to its task is read as its parent, and one from a point to
 * another as one group; after it, every directed link stays a link, and a new link says
 * nothing of it.
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import type { Recorded } from "../../src/domain/events.ts";
import { findElement, replay } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { T0 } from "../support.ts";

const SPRINT =
  'board new "Sprint" --format kanban --id sprint\nadd story "Payer"\nadd task "Brancher la banque"';

function hubWith(script: string): Hub {
  const hub = new Hub(memoryJournal(), () => new Date(T0));
  hub.dispatch(parseBatch(script, "sprint").map(parseCommand), { actor: "agent" });
  return hub;
}

const at = { ts: T0, actor: "agent" as const };
/** The parent of T1 on the only board, as the journal reads. */
const parentOfT1 = (events: readonly Recorded[]) => {
  const board = replay(events).boards[0];
  return board ? findElement(board, "T1")?.parent : undefined;
};
const edgesOf = (events: readonly Recorded[]) =>
  replay(events).boards[0]?.edges.map((e) => `${e.src}>${e.dst}`);
const marks = (events: readonly Recorded[]) => events.filter((e) => e.event === "JournalVersioned");

describe("the journal says once from which point a link is a link (T464)", () => {
  test("a link laid now is a link, and carries nothing to say so", () => {
    const hub = hubWith(`${SPRINT}\nlink S1 T1`);
    expect(edgesOf(hub.events)).toEqual(["S1>T1"]);
    expect(parentOfT1(hub.events)).toBeUndefined();
    const laid = hub.events.find((e) => e.event === "EdgeAdded");
    expect(laid && "relation" in laid).toBe(false);
  });

  test("written once, at the first write on a board, never at start", () => {
    const empty = new Hub(memoryJournal(), () => new Date(T0));
    expect(marks(empty.events)).toEqual([]);
    const hub = hubWith(SPRINT);
    hub.dispatch([parseCommand({ kind: "link", board: "sprint", src: "S1", dst: "T1" })], { actor: "human" });
    expect(marks(hub.events)).toHaveLength(1);
    expect(hub.events[0]?.event).toBe("JournalVersioned");
  });

  test("before the mark, an older journal's link from a story to its task is its parent; after it, a link", () => {
    const hub = hubWith(SPRINT);
    const made = hub.events.filter((e) => e.event !== "JournalVersioned");
    const seq = made.at(-1)?.seq ?? 0;
    const older: Recorded = {
      ...at,
      seq: seq + 1,
      event: "EdgeAdded",
      board: "sprint",
      src: "S1",
      dst: "T1",
    };
    expect(parentOfT1([...made, older])).toBe("S1");
    expect(edgesOf([...made, older])).toEqual([]);
    const marked: Recorded = { ...at, seq: seq + 1, event: "JournalVersioned", version: 2 };
    const asNew = [...made, marked, { ...older, seq: seq + 2 }];
    expect(parentOfT1(asNew)).toBeUndefined();
    expect(edgesOf(asNew)).toEqual(["S1>T1"]);
  });
});
