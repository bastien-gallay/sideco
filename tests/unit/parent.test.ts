/**
 * A card's parent, distinct from its links (T455, S451 decided by Bastien in N372): a task is attached to its
 * story and detached from it by gestures of their own; a link is a relation only. The links story → task an
 * older journal holds are read as attachments, and the journal is not rewritten.
 */
import { describe, expect, test } from "bun:test";
import { describeChanges } from "../../src/domain/digest.ts";
import type { Recorded } from "../../src/domain/events.ts";
import { kinOf } from "../../src/domain/kin.ts";
import { apply, findElement } from "../../src/domain/workspace.ts";
import { T0, type Table, table } from "../support.ts";

const SPRINT = `
board new "Sprint" --format kanban --id sprint
add story "Payer en ligne"
add task "Brancher la banque"
add task "Écran de paiement"
add story "Suivre un colis"
`;

/** An event as an older journal holds it, before T455. */
function old(t: Table, event: Record<string, unknown>): void {
  const recorded = { seq: t.ws.seq + 1, ts: T0, actor: "agent", ...event } as Recorded;
  t.events.push(recorded);
  apply(t.ws, recorded);
}

const parentOf = (t: Table, id: string) => findElement(t.board(), id)?.parent;

describe("an older journal's link from a story to its task", () => {
  test("is read as an attachment, not a link", () => {
    const t = table(SPRINT);
    old(t, { event: "EdgeAdded", board: "sprint", src: "S1", dst: "T1" });
    expect(parentOf(t, "T1")).toBe("S1");
    expect(t.board().edges).toEqual([]);
    expect(kinOf(t.board(), "S1")).toMatchObject({ children: ["T1"], done: 0 });
  });

  test("taken off, lets the task go", () => {
    const t = table(SPRINT);
    old(t, { event: "EdgeAdded", board: "sprint", src: "S1", dst: "T1" });
    old(t, { event: "EdgeRemoved", board: "sprint", src: "S1", dst: "T1" });
    expect(parentOf(t, "T1")).toBeUndefined();
  });

  test("a second story linked to the same task stays a link: a card has one parent", () => {
    const t = table(SPRINT);
    old(t, { event: "EdgeAdded", board: "sprint", src: "S1", dst: "T1" });
    old(t, { event: "EdgeAdded", board: "sprint", src: "S2", dst: "T1" });
    expect(parentOf(t, "T1")).toBe("S1");
    expect(t.board().edges.map((e) => [e.src, e.dst])).toEqual([["S2", "T1"]]);
  });
});

describe("attach and detach", () => {
  test("attach gives the task its story; a link made now stays a link", () => {
    const t = table(`${SPRINT}attach T1 S1\nlink S1 T2`);
    expect(parentOf(t, "T1")).toBe("S1");
    expect(parentOf(t, "T2")).toBeUndefined();
    expect(t.board().edges.map((e) => [e.src, e.dst])).toEqual([["S1", "T2"]]);
    expect(kinOf(t.board(), "S1").children).toEqual(["T1"]);
  });

  test("a task split from its story by Split into a task is attached, not linked", () => {
    const t = table(`${SPRINT}add task "Relire" --from S1`);
    const task = t.board().elements.at(-1)?.id ?? "";
    expect(parentOf(t, task)).toBe("S1");
    expect(t.board().edges).toEqual([]);
  });

  test("attach to another story moves the task; detach lets it go; the same again changes nothing", () => {
    const t = table(`${SPRINT}attach T1 S1`);
    t.script("attach T1 S2");
    expect(parentOf(t, "T1")).toBe("S2");
    const seq = t.seq;
    t.script("attach T1 S2");
    expect(t.seq).toBe(seq);
    t.script("detach T1");
    expect(parentOf(t, "T1")).toBeUndefined();
    t.script("detach T1");
    expect(t.seq).toBe(seq + 1);
  });

  test("refuses a card there is not, a kind that does not split into the other, and a card to itself", () => {
    const t = table(SPRINT);
    expect(() => t.script("attach T9 S1")).toThrow("T9");
    expect(() => t.script("attach S2 S1")).toThrow("cannot be attached to");
    expect(() => t.script("attach T2 T1")).toThrow("cannot be attached to");
  });

  test("each is undone, and done again", () => {
    const t = table(`${SPRINT}attach T1 S1`, "human");
    t.script("attach T1 S2", "human");
    t.script("undo", "human");
    expect(parentOf(t, "T1")).toBe("S1");
    t.script("detach T1", "human");
    t.script("undo", "human");
    expect(parentOf(t, "T1")).toBe("S1");
    t.script("redo", "human");
    expect(parentOf(t, "T1")).toBeUndefined();
  });

  test("a story removed and brought back keeps its tasks; a task removed and brought back keeps its story", () => {
    const t = table(`${SPRINT}attach T1 S1`, "human");
    t.script("rm T1", "human");
    t.script("undo", "human");
    expect(parentOf(t, "T1")).toBe("S1");
    t.script("rm S1", "human");
    expect(kinOf(t.board(), "T1").parent).toBeUndefined();
    t.script("undo", "human");
    expect(kinOf(t.board(), "T1").parent).toBe("S1");
  });

  test("a story renumbered keeps its tasks", () => {
    const t = table(`${SPRINT}attach T1 S1\nrenumber S1 S9`);
    expect(parentOf(t, "T1")).toBe("S9");
  });

  test("is told to the agent", () => {
    const t = table(SPRINT);
    const mark = t.seq;
    t.script("attach T1 S1\nattach T2 S1\ndetach T2", "human");
    expect(describeChanges(t.events, mark).text.split("\n")).toEqual([
      'board sprint "Sprint"',
      "  ~ T1 attached to S1",
    ]);
  });
});
