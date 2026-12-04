/**
 * A card's parent, distinct from its links (T455, S451 decided by Bastien in N372): a task is attached to its
 * story and detached from it by gestures of their own; a link is a relation only. The links story → task an
 * older journal holds are read as attachments, and the journal is not rewritten.
 */
import { describe, expect, test } from "bun:test";
import { describeBoard, describeCard, moveSaid } from "../../src/domain/describe.ts";
import { describeChanges } from "../../src/domain/digest.ts";
import type { Recorded } from "../../src/domain/events.ts";
import { toMermaid } from "../../src/domain/export/mermaid.ts";
import { fromModel, toModel } from "../../src/domain/export/model.ts";
import { kinOf } from "../../src/domain/kin.ts";
import { apply, findBoard, findElement } from "../../src/domain/workspace.ts";
import { olderTable, T0, type Table, table } from "../support.ts";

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
    const t = olderTable(SPRINT);
    old(t, { event: "EdgeAdded", board: "sprint", src: "S1", dst: "T1" });
    expect(parentOf(t, "T1")).toBe("S1");
    expect(t.board().edges).toEqual([]);
    expect(kinOf(t.board(), "S1")).toMatchObject({ children: ["T1"], done: 0 });
  });

  test("taken off, lets the task go", () => {
    const t = olderTable(SPRINT);
    old(t, { event: "EdgeAdded", board: "sprint", src: "S1", dst: "T1" });
    old(t, { event: "EdgeRemoved", board: "sprint", src: "S1", dst: "T1" });
    expect(parentOf(t, "T1")).toBeUndefined();
  });

  test("a second story linked to the same task stays a link: a card has one parent", () => {
    const t = olderTable(SPRINT);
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

describe("a card moved to another board (T455)", () => {
  const TWO = `board new "Archive" --format kanban --id archive\n${SPRINT}attach T1 S1\nattach T2 S1`;
  const on = (t: Table, board: string, id: string) => {
    const b = findBoard(t.ws, board);
    return b && findElement(b, id);
  };

  test("keeps its parent when the parent goes with it", () => {
    const t = table(TWO);
    t.script("move S1 T1 T2 --to-board archive", "agent", "sprint");
    expect(on(t, "archive", "T1")?.parent).toBe("S1");
    expect(on(t, "archive", "T2")?.parent).toBe("S1");
  });

  test("lets it fall otherwise, and so do the parts a story leaves behind; the command says so", () => {
    const t = table(TWO);
    const before = structuredClone(t.ws);
    t.script("move T1 --to-board archive", "agent", "sprint");
    expect(on(t, "archive", "T1")?.parent).toBeUndefined();
    expect(moveSaid(before, { board: "sprint", ids: ["T1"], to: "archive" })).toEqual([
      'T1 is no longer a part of S1, which stays on "sprint"',
    ]);
    const again = structuredClone(t.ws);
    t.script("move S1 --to-board archive", "agent", "sprint");
    expect(on(t, "sprint", "T2")?.parent).toBeUndefined();
    expect(moveSaid(again, { board: "sprint", ids: ["S1"], to: "archive" })).toEqual([
      'T2 stays on "sprint", no longer a part of S1',
    ]);
  });

  test("one undo brings the card back with its parent, and the part left behind attached again", () => {
    const t = table(TWO, "human");
    t.script("move S1 --to-board archive", "human", "sprint");
    t.script("undo", "human", "sprint");
    expect(on(t, "sprint", "S1")).toBeDefined();
    expect(on(t, "sprint", "T2")?.parent).toBe("S1");
  });

  test("a copy keeps the parts copied with their parent, and a link between them stays a link", () => {
    const t = table(`${TWO}\ndetach T2\nlink S1 T2`);
    t.script("copy S1 T1 T2 --to-board archive", "agent", "sprint");
    const archive = findBoard(t.ws, "archive");
    const [story, task, other] = archive?.elements ?? [];
    expect(task?.parent).toBe(story?.id);
    expect(other?.parent).toBeUndefined();
    expect(archive?.edges.map((e) => `${e.src}>${e.dst}`)).toEqual([`${story?.id}>${other?.id}`]);
  });
});

describe("the model file (T455)", () => {
  test("says each card's parent, and reads it back", () => {
    const t = table(`${SPRINT}attach T1 S1\nlink S2 T2`);
    const model = toModel(t.board());
    expect(model.elements.find((e) => e.id === "T1")?.parent).toBe("S1");
    const back = table("");
    for (const command of fromModel(model, "copie")) back.do(command);
    const board = findBoard(back.ws, "copie");
    expect(board && findElement(board, "T1")?.parent).toBe("S1");
    expect(board?.edges.map((e) => `${e.src}>${e.dst}`)).toEqual(["S2>T2"]);
  });

  test("an older file's link from a story to its task is read as its parent, the first only", () => {
    const old = {
      version: 3,
      format: "kanban",
      elements: [
        { id: "S1", type: "story", label: "Payer" },
        { id: "S2", type: "story", label: "Suivre" },
        { id: "T1", type: "task", label: "Brancher", lane: "todo" },
      ],
      edges: [
        { src: "S1", dst: "T1" },
        { src: "S2", dst: "T1" },
      ],
    };
    const back = table("");
    for (const command of fromModel(old, "ancien")) back.do(command);
    const board = findBoard(back.ws, "ancien");
    expect(board && findElement(board, "T1")?.parent).toBe("S1");
    expect(board?.edges.map((e) => `${e.src}>${e.dst}`)).toEqual(["S2>T1"]);
  });
});

test("the exports and show say the parent beside the task's title (T455)", () => {
  const t = table(`${SPRINT}attach T1 S1`);
  expect(toMermaid(t.board())).toContain("T1[T1 Brancher la banque ↳ S1]");
  expect(describeBoard(t.board())).toContain('T1 task "Brancher la banque" ↳ S1');
  expect(describeCard(t.board(), "S1")).toContain("parts (0 of 1 done)\n  T1");
});

test("a task added from its story with a named edge is linked, not attached: its name stays (T455)", () => {
  const t = table(`${SPRINT}add task "Bloquée" --from S1 --edge "bloque"`);
  const task = t.board().elements.at(-1)?.id ?? "";
  expect(parentOf(t, task)).toBeUndefined();
  expect(t.board().edges).toMatchObject([{ src: "S1", dst: task, label: "bloque" }]);
  // Replayed, the link is still a link.
  const again = table("");
  for (const e of t.events) apply(again.ws, e);
  expect(findBoard(again.ws, "sprint")?.edges).toMatchObject([{ src: "S1", dst: task, label: "bloque" }]);
});

test("a story removed is no longer said as the parent of its tasks, in the files either (T455)", () => {
  const t = table(`${SPRINT}attach T1 S1\nrm S1`);
  expect(toModel(t.board()).elements.find((e) => e.id === "T1")?.parent).toBeUndefined();
  expect(toMermaid(t.board())).not.toContain("↳");
  expect(parentOf(t, "T1")).toBe("S1");
});
