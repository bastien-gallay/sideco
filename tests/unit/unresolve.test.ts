/**
 * A closed thread opened again (T448, decided by Bastien in N365): a reply to
 * it reopens it, as a ticket does, and `sideco unresolve N1` does so alone.
 */
import { describe, expect, test } from "bun:test";
import { describeChanges } from "../../src/domain/digest.ts";
import { ORDERING, table } from "../support.ts";

const CLOSED = `${ORDERING}
note "Qui réserve ?" --on R1
reply N1 "L'entrepôt"
resolve N1`;

const open = (script: string) =>
  table(CLOSED)
    .script(script, "human")
    .board()
    .notes.map((n) => [n.id, n.resolved]);

describe("unresolve", () => {
  test("opens the whole thread again, its replies too", () => {
    expect(open("unresolve N1")).toEqual([
      ["N1", false],
      ["N2", false],
    ]);
  });

  test("is named by any note of the thread, as resolve is", () => {
    expect(open("unresolve N2")).toEqual([
      ["N1", false],
      ["N2", false],
    ]);
  });

  test("changes nothing on an open thread, and refuses a note there is not", () => {
    const t = table(`${ORDERING}\nnote "Qui réserve ?"`);
    const before = t.seq;
    t.script("unresolve N1");
    expect(t.seq).toBe(before);
    expect(() => t.script("unresolve N9")).toThrow("no note N9");
  });

  test("with a reply, in one batch: the thread is open and holds the answer", () => {
    expect(open('unresolve N1\nreply N1 "Non, nous"')).toEqual([
      ["N1", false],
      ["N2", false],
      ["N3", false],
    ]);
  });

  test("is told to the agent, the reply after it", () => {
    const t = table(CLOSED);
    const mark = t.seq;
    t.script('unresolve N1\nreply N1 "Non, nous"', "human");
    expect(describeChanges(t.events, mark).text.split("\n")).toEqual([
      'board commande "Passage de commande"',
      "  ↺ note N1 reopened",
      "  reply N3 to N1 on R1: Non, nous",
    ]);
  });

  test("a thread opened, closed and opened again unseen is told as it stands: its notes, no close, no reopen", () => {
    const t = table(ORDERING);
    const mark = t.seq;
    t.script(
      'note "Qui réserve ?" --on R1\nreply N1 "L\'entrepôt"\nresolve N1\nunresolve N1\nreply N1 "Non, nous"',
      "human",
    );
    expect(describeChanges(t.events, mark).text.split("\n")).toEqual([
      'board commande "Passage de commande"',
      "  note N1 on R1: Qui réserve ?",
      "  reply N2 to N1 on R1: L'entrepôt",
      "  reply N3 to N1 on R1: Non, nous",
    ]);
  });
});
