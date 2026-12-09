import { describe, expect, test } from "bun:test";
import { said } from "../../src/domain/take-back.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { table } from "../support.ts";

const TWO = `
board new "Archive" --format kanban --id archive
board new "Sprint" --format kanban --id sprint
add task "Écrire" --lane done --detail "Livré."
add task "Relire" --lane done
add task "Publier"
label T1 type:bug
link T1 T2 "suite"
link T3 T1
`;

const on = (t: ReturnType<typeof table>, board: string) => {
  const b = findBoard(t.ws, board);
  if (!b) throw new Error(`no board ${board}`);
  return b;
};

describe("move --to-board", () => {
  test("the cards go to the other board under their ids, whole, with the links between them", () => {
    const t = table(TWO);
    t.script("move T1 T2 --to-board archive", "agent", "sprint");
    expect(on(t, "sprint").elements.map((e) => e.id)).toEqual(["T3"]);
    expect(on(t, "sprint").edges).toEqual([]);
    const archive = on(t, "archive");
    expect(archive.elements.map((e) => [e.id, e.label, e.lane, e.detail, e.labels])).toEqual([
      ["T1", "Écrire", "done", "Livré.", ["type:bug"]],
      ["T2", "Relire", "done", undefined, undefined],
    ]);
    expect(archive.edges.map((e) => [e.src, e.dst, e.label])).toEqual([["T1", "T2", "suite"]]);
  });

  test("their ids are still never given again", () => {
    const t = table(TWO);
    t.script("move T1 --to-board archive", "agent", "sprint");
    expect(() => t.script('add task "x" --id T1', "agent", "sprint")).toThrow("T1 was already used");
    expect(t.do({ kind: "add", board: "sprint", type: "task", label: "Suite" })).toBe("T4");
  });

  test("a lane the other board lacks gives way to --lane, or to the kind's home there", () => {
    const t = table(`${TWO}lane add "Revue" --before done\nmove T3 --lane lane-1`);
    t.script("move T3 --to-board archive", "agent", "sprint");
    expect(on(t, "archive").elements.map((e) => [e.id, e.lane])).toEqual([["T3", "todo"]]);
    t.script("move T1 --to-board archive --lane doing", "agent", "sprint");
    expect(on(t, "archive").elements.find((e) => e.id === "T1")?.lane).toBe("doing");
  });

  test("refused: the same board, a board that is not there, a card not there", () => {
    const t = table(`${TWO}board new "Rétro" --format retro --id retro`);
    expect(() => t.script("move T1 --to-board sprint", "agent", "sprint")).toThrow("already on");
    expect(() => t.script("move T1 --to-board nulle", "agent", "sprint")).toThrow("nulle");
    expect(() => t.script("move T9 --to-board archive", "agent", "sprint")).toThrow("T9");
    expect(on(t, "sprint").elements).toHaveLength(3);
  });

  // A kind crosses by its letter, the concept, not by its name (S472, D51): an event storming's system is external.
  const STORMING = `board new "Domaine" --id domaine
add system "Banque" --col 1
add actor "Client" --col 1
board new "Contexte" --format c4-context --id contexte
board new "Flux" --format flow --id flux
board new "Rétro" --format retro --id retro`;

  test.each(["move", "copy"])(
    "%s: a card takes the kind of its letter there, an external X and a person P (S472)",
    (verb) => {
      const t = table(STORMING);
      t.script(`${verb} X1 P1 --to-board contexte`, "agent", "domaine");
      expect(on(t, "contexte").elements.map((e) => [e.id[0], e.type])).toEqual([
        ["X", "external"],
        ["P", "person"],
      ]);
    },
  );

  test("a letter the other workshop has not is refused, the kinds it takes named (S472)", () => {
    const t = table(`${STORMING}\nadd action "Payer" --board flux`);
    expect(() => t.script("move F1 --to-board retro", "agent", "flux")).toThrow(
      'Retrospective has no "action (F)" (types: point (Q), action (T)): F1 cannot go there',
    );
    expect(() => t.script("copy F1 --to-board retro", "agent", "flux")).toThrow('no "action (F)"');
    // A flow and a retro share no kind: no retype would let F1 cross, so the refusal offers none.
    expect(() => t.script("move F1 --to-board retro", "agent", "flux")).not.toThrow("retype");
  });

  test("a card under a former letter is not moved where that letter is another kind's: renumber it first (S472)", () => {
    const t = table(STORMING);
    t.ws.boards[0]?.elements.push({ ...t.ws.boards[0].elements[1], id: "X7" } as never);
    expect(() => t.script("move X7 --to-board contexte", "agent", "domaine")).toThrow(
      'X7 cannot move to "contexte": X stands for external there, not person; sideco renumber X7 first',
    );
    t.script("copy X7 --to-board contexte", "agent", "domaine");
    expect(on(t, "contexte").elements.map((e) => [e.id, e.type])).toEqual([["P2", "person"]]);
  });

  test("a card of a kind its own workshop does not know is refused, not guessed from its id (S472)", () => {
    const t = table(STORMING);
    t.ws.boards[0]?.elements.push({ ...t.ws.boards[0].elements[1], id: "P9", type: "policy-old" } as never);
    expect(() => t.script("move P9 --to-board contexte", "agent", "domaine")).toThrow(
      'P9 is a "policy-old", a kind Event Storming does not know',
    );
  });

  test("a card under a letter its kind took before still moves: the letter is that kind's (S472)", () => {
    const t = table(`board new "Flux" --format flow --id flux
board new "Autre" --format flow --id autre`);
    t.do({ kind: "add", board: "flux", type: "action", label: "Ancienne", id: "S9" });
    t.script("move S9 --to-board autre", "agent", "flux");
    expect(on(t, "autre").elements.map((e) => e.id)).toEqual(["S9"]);
  });

  // Once two undos, one per board, with the cards on no board between them: one undo now (T442).
  test("one undo, on either board, takes them back home; one redo sends them again", () => {
    for (const where of ["sprint", "archive"]) {
      const t = table(TWO);
      t.script("move T1 T2 --to-board archive", "agent", "sprint");
      t.script("undo", "agent", where);
      expect(on(t, "archive").elements).toEqual([]);
      expect(on(t, "sprint").elements.map((e) => e.id)).toEqual(["T1", "T2", "T3"]);
      expect(on(t, "sprint").edges.map((e) => [e.src, e.dst])).toEqual([
        ["T1", "T2"],
        ["T3", "T1"],
      ]);
      t.script("redo", "agent", where);
      expect(on(t, "archive").elements.map((e) => e.id)).toEqual(["T1", "T2"]);
      expect(on(t, "sprint").elements.map((e) => e.id)).toEqual(["T3"]);
    }
  });

  test("undo --dry-run says both boards it would touch, and touches none", () => {
    const t = table(TWO);
    t.script("move T1 T2 --to-board archive", "agent", "sprint");
    expect(said(t.ws, { kind: "undo", board: "sprint" }, { actor: "agent" }, true)).toMatch(
      /^would undo seq \d+: .*, on (archive and sprint|sprint and archive)$/,
    );
    expect(on(t, "archive").elements.map((e) => e.id)).toEqual(["T1", "T2"]);
  });

  test("taken back across the boards only when the other board's last gesture is that arrival, by the same author", () => {
    const t = table(TWO);
    t.script("move T1 T2 --to-board archive", "agent", "sprint");
    t.script('rename T1 "Écrit"', "agent", "archive");
    expect(() => t.script("undo", "agent", "sprint")).toThrow('is on "archive" now: undo there first');
    // The human's own gesture on the archive does not stand in the way of Claude's.
    const u = table(TWO);
    u.script("move T1 T2 --to-board archive", "agent", "sprint");
    u.script('add task "Autre"', "human", "archive");
    u.script("undo", "agent", "sprint");
    expect(on(u, "sprint").elements.map((e) => e.id)).toEqual(["T1", "T2", "T3"]);
    // The human's move is not Claude's to take back: Claude's own gestures on the cards it moved are refused.
    const v = table(TWO);
    v.script("move T1 T2 --to-board archive", "human", "sprint");
    expect(() => v.script("undo", "agent", "sprint")).toThrow("changed since by the human");
    expect(on(v, "archive").elements.map((e) => e.id)).toEqual(["T1", "T2"]);
  });
});

describe("move --to-board, with the notes on the cards (T368)", () => {
  const NOTED = `${TWO}
note "À relire" --on T1
reply N1 "Vu"
note "Plus tard" --on T3
note "Le sprint"
`;
  const notes = (t: ReturnType<typeof table>, board: string) => on(t, board).notes.map((n) => n.id);

  test("a card's threads go with it, replies and all, and come back when it is undone; the others stay", () => {
    const t = table(NOTED);
    t.script("move T1 --to-board archive", "agent", "sprint");
    expect(notes(t, "archive")).toEqual(["N1", "N2"]);
    expect(notes(t, "sprint")).toEqual(["N3", "N4"]);
    // One undo takes both halves back (T442); a second would take back Claude's last note (T453).
    t.script("undo", "agent", "archive");
    expect(notes(t, "archive")).toEqual([]);
    expect(notes(t, "sprint").toSorted()).toEqual(["N1", "N2", "N3", "N4"]);
  });
});

describe("move --to-board, on a timeline (T367)", () => {
  test("each card keeps its column", () => {
    const t = table(`
board new "Archive" --format story-map --id archive
board new "Carte" --format story-map --id carte
add story "Chercher" --col 1
add story "Payer" --col 3
add story "Livrer" --col 3
`);
    t.script("move S1 S2 S3 --to-board archive", "agent", "carte");
    expect(on(t, "archive").elements.map((e) => [e.id, e.col])).toEqual([
      ["S1", 1],
      ["S2", 3],
      ["S3", 3],
    ]);
  });
});
