/**
 * Reading a part of a board: one lane, one column, the notes, the cards without
 * their details, or one card with what is tied to it. The first line says what
 * part it is, so that a part is never taken for the whole.
 */
import { describe, expect, test } from "bun:test";
import { checkShow } from "../../src/domain/describe.ts";
import { describeBoard, describeCard } from "../../src/domain/digest.ts";
import { KANBAN, LANED_MAP, ORDERING, table } from "../support.ts";

const kanban = () =>
  table(KANBAN).script(
    'detail T2 "Stop, PreToolUse"\nnote "Lequel d\'abord ?" --on T2\nnote "Sprint trop chargé"\nlink T2 B1 "bloqué par"',
  );

describe("a part of a board", () => {
  test("one lane: its cards, the links and the notes that touch them", () => {
    const shown = describeBoard(kanban().board(), { lane: "doing" });
    expect(shown.split("\n")[0]).toMatch(/^# sprint — Sprint 12 \(kanban, seq \d+\) · part: lane doing$/);
    expect(shown).toContain('  T2 task "Brancher les hooks" — Stop, PreToolUse');
    expect(shown).toContain("  B1 blocker");
    expect(shown).not.toContain("T1 task");
    expect(shown).not.toContain("lane todo");
    expect(shown).toContain('  T2 -> B1 "bloqué par"');
    expect(shown).toContain("N1 by agent on T2");
    expect(shown).not.toContain("Sprint trop chargé");
  });

  test("one column of a timeline", () => {
    const shown = describeBoard(table(ORDERING).board(), { col: 2 });
    expect(shown).toContain("· part: col 2");
    expect(shown).toContain("  R1 policy");
    expect(shown).not.toContain("col 1");
    expect(shown).not.toContain("P1 actor");
    // A link is shown as soon as one of its ends is.
    expect(shown).toContain("  E1 -> R1");
    expect(shown).not.toContain("C1 -> E1");
  });

  test("brief: the cards without their details", () => {
    const shown = describeBoard(kanban().board(), { brief: true });
    expect(shown).toContain("· part: brief");
    expect(shown).toContain('  T2 task "Brancher les hooks"\n');
    expect(shown).not.toContain("Stop, PreToolUse");
    expect(shown).toContain("lane todo");
  });

  test("notes: the open threads and nothing else", () => {
    const shown = describeBoard(kanban().board(), { notes: true });
    expect(shown).toContain("· part: notes");
    expect(shown).toContain("N1 by agent on T2");
    expect(shown).toContain("Sprint trop chargé");
    expect(shown).not.toContain("T2 task");
    expect(shown).not.toContain("links");
  });

  test("parts combine, and a part the board does not have is refused", () => {
    const shown = describeBoard(kanban().board(), { lane: "doing", brief: true });
    expect(shown).toContain("· part: lane doing, brief");
    expect(shown).not.toContain("Stop, PreToolUse");
    expect(() => describeBoard(kanban().board(), { lane: "nowhere" })).toThrow('no column "nowhere"');
    expect(() => describeBoard(kanban().board(), { col: 2 })).toThrow("Kanban boards have no columns");
    expect(() => describeBoard(table(ORDERING).board(), { lane: "todo" })).toThrow("have no columns");
  });

  test("the whole board says no part", () => {
    expect(describeBoard(kanban().board()).split("\n")[0]).not.toContain("part");
  });
});

describe("a lane of a story map (T433)", () => {
  test("its stories, with the activities and steps of their columns", () => {
    const shown = describeBoard(table(LANED_MAP).board(), { lane: "lane-1" });
    expect(shown.split("\n")[0]).toEndWith("· part: lane lane-1");
    for (const words of [
      "Voir le catalogue",
      "Par carte",
      "Acheter",
      "Choisir",
      "Payer",
      "Régler",
      "lane lane-1",
    ])
      expect(shown).toContain(words);
    for (const words of ["Filtrer", "Plus tard", "lane-2", "to-sort"]) expect(shown).not.toContain(words);
  });

  test("a lane that crosses one activity leaves the other out", () => {
    const shown = describeBoard(table(LANED_MAP).board(), { lane: "lane-2" });
    expect(shown).toContain("Filtrer");
    expect(shown).toContain("Acheter");
    expect(shown).not.toContain("Payer");
    expect(shown).not.toContain("col 2");
  });

  test("a map of one lane still has To sort, though it draws no band for it", () => {
    const single = table('board new "Seule" --format story-map --id seule\nadd story "Une" --col 1');
    expect(describeBoard(single.board(), { lane: "to-sort" })).toContain('"Une"');
  });

  test("its column still reads as one, and a lane it does not have is refused", () => {
    expect(describeBoard(table(LANED_MAP).board(), { col: 2 })).toContain("Par carte");
    expect(() => describeBoard(table(LANED_MAP).board(), { lane: "lane-9" })).toThrow(
      'Story Mapping has no lane "lane-9" (lanes: lane-1, lane-2, to-sort)',
    );
  });
});

describe("one card", () => {
  test("its line, where it is, its links and its open threads; a closed one by its id (T577)", () => {
    const t = kanban().script('reply N1 "Stop d\'abord"\nresolve N1');
    expect(describeCard(t.board(), "T2").split("\n")).toEqual([
      expect.stringMatching(/^# sprint — Sprint 12 \(kanban, seq \d+\) · part: card T2$/),
      '  T2 task "Brancher les hooks" — Stop, PreToolUse',
      "  in lane doing (Doing)",
      "links",
      '  T2 -> B1 "bloqué par"',
      "resolved: N1 (--resolved to read them)",
    ]);
  });

  test("what a reading leaves unsaid is refused, not ignored (T577)", () => {
    expect(() => checkShow(false, { resolved: true })).toThrow("resolved is for one card");
    expect(() => checkShow(true, { details: true })).toThrow("details and brief are for a board");
    expect(() => checkShow(false, { details: true, brief: true })).toThrow("opposite things");
    expect(() => checkShow(true, { resolved: true })).not.toThrow();
  });

  test("its closed threads whole when asked, with --resolved", () => {
    const t = kanban().script('reply N1 "Stop d\'abord"\nresolve N1');
    const shown = describeCard(t.board(), "T2", undefined, true);
    expect(shown.split("\n")).toEqual([
      expect.stringMatching(/^# sprint — Sprint 12 \(kanban, seq \d+\) · part: card T2$/),
      '  T2 task "Brancher les hooks" — Stop, PreToolUse',
      "  in lane doing (Doing)",
      "links",
      '  T2 -> B1 "bloqué par"',
      "notes",
      "  N1 by agent on T2: Lequel d'abord ? (resolved)",
      "    N3 by agent: Stop d'abord",
    ]);
  });

  test("in a timeline it says its column; an unknown card is refused", () => {
    expect(describeCard(table(ORDERING).board(), "R1")).toContain("  in col 2");
    expect(() => describeCard(table(ORDERING).board(), "Z9")).toThrow("no card Z9");
  });
});
