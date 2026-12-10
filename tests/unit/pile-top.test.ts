/**
 * The top of a retro's pile, chosen (T460, S455): shared, in the journal, read by
 * Claude. The card put on top last is the one seen; none put, the oldest. A card
 * just gathered into the pile may be put on top as any other.
 */
import { expect, test } from "bun:test";
import { describeBoard, describeCard, describeChanges } from "../../src/domain/digest.ts";
import { kinOf } from "../../src/domain/kin.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { shownAs } from "../../src/domain/layout/piles.ts";
import { table } from "../support.ts";

const RETRO = `board new "Rétro" --format retro --id retro
add point "Trop de réunions" --lane went-badly
add point "Réunions trop longues" --lane went-badly
add point "Réunions sans ordre du jour" --lane went-badly
gather Q1 Q2 Q3`;

test("a card put on top is the one seen: it counts the others, which stand under it", () => {
  const t = table(RETRO);
  expect(shownAs(t.board(), "Q3")).toBe("Q1");
  t.do({ kind: "top", board: "retro", id: "Q3" }, "human");
  expect(t.events.at(-1)?.event).toBe("ElementTopped");
  expect(shownAs(t.board(), "Q1")).toBe("Q3");
  const cards = layoutBoard(t.board()).cards;
  expect(cards.map((c) => c.id)).toEqual(["Q3"]);
  expect(cards[0]?.kin).toBe("+2");
  expect(kinOf(t.board(), "Q1").parent).toBe("Q3");
});

test("put on top once more, or a card in no pile: nothing to do, or no such pile", () => {
  const t = table(`${RETRO}\nadd point "Bonne entraide" --lane went-well`);
  const seq = t.events.length;
  t.do({ kind: "top", board: "retro", id: "Q1" });
  expect(t.events.length).toBe(seq);
  expect(() => t.do({ kind: "top", board: "retro", id: "Q4" })).toThrow("Q4 is in no pile");
});

test("a card gathered into the pile may be put on top", () => {
  const t = table(`${RETRO}\nadd point "Réunions : synthèse" --lane went-badly\ngather Q4 Q1\ntop Q4`);
  expect(shownAs(t.board(), "Q2")).toBe("Q4");
});

test("an undo puts the card that was on top back on top", () => {
  const t = table(RETRO);
  t.do({ kind: "top", board: "retro", id: "Q2" }, "human");
  t.do({ kind: "undo", board: "retro" }, "human");
  expect(shownAs(t.board(), "Q2")).toBe("Q1");
});

test("a card out of its pile leaves its place on top: gathered elsewhere, it is under that pile's top", () => {
  const t = table(
    `${RETRO}\nadd point "Lenteurs" --lane went-badly\nadd point "Lenteurs, encore" --lane went-badly\ngather Q4 Q5`,
  );
  t.do({ kind: "top", board: "retro", id: "Q5" });
  t.do({ kind: "top", board: "retro", id: "Q3" });
  t.do({ kind: "ungather", board: "retro", id: "Q3" });
  t.do({ kind: "gather", board: "retro", ids: ["Q4", "Q3"] });
  expect(shownAs(t.board(), "Q3")).toBe("Q5");
});

test("an undo leaves alone the card that was on top, once it is in another pile", () => {
  const t = table(
    `${RETRO}\nadd point "Lenteurs" --lane went-badly\nadd point "Lenteurs, encore" --lane went-badly\ngather Q4 Q5\ntop Q5`,
  );
  t.do({ kind: "top", board: "retro", id: "Q2" }, "human");
  t.do({ kind: "ungather", board: "retro", id: "Q1" });
  t.do({ kind: "gather", board: "retro", ids: ["Q5", "Q1"] });
  t.do({ kind: "undo", board: "retro" }, "human");
  expect(shownAs(t.board(), "Q4")).toBe("Q5");
});

test("the top removed comes back on top with an undo", () => {
  const t = table(RETRO);
  t.do({ kind: "top", board: "retro", id: "Q3" }, "human");
  t.do({ kind: "remove", board: "retro", id: "Q3" }, "human");
  expect(shownAs(t.board(), "Q2")).toBe("Q1");
  t.do({ kind: "undo", board: "retro" }, "human");
  expect(shownAs(t.board(), "Q2")).toBe("Q3");
});

test("sideco show names the top and the cards under it; Claude is told the card put on top", () => {
  const t = table(RETRO);
  const before = t.events.at(-1)?.seq ?? 0;
  t.do({ kind: "top", board: "retro", id: "Q2" }, "human");
  const shown = describeBoard(t.board());
  expect(shown).toContain('Q2 point "Réunions trop longues" (on top of Q1, Q3)');
  expect(shown).toContain('Q1 point "Trop de réunions" (under Q2)');
  expect(describeCard(t.board(), "Q3")).toContain("(under Q2)");
  expect(describeChanges(t.events, before).text).toContain("~ Q2 put on top of Q1, Q3");
});

test("the top taken out of its pile comes back on top with an undo (T673)", () => {
  const t = table(RETRO);
  t.do({ kind: "top", board: "retro", id: "Q3" }, "human");
  t.do({ kind: "ungather", board: "retro", id: "Q3" }, "human");
  expect(shownAs(t.board(), "Q2")).toBe("Q1");
  t.do({ kind: "undo", board: "retro" }, "human");
  expect(shownAs(t.board(), "Q1")).toBe("Q3");
  expect(kinOf(t.board(), "Q3").children).toEqual(["Q1", "Q2"]);
  // Redone, it is out again, and the pile is as it was then.
  t.do({ kind: "redo", board: "retro" }, "human");
  expect(t.board().elements.find((e) => e.id === "Q3")?.group).toBeUndefined();
  expect(shownAs(t.board(), "Q2")).toBe("Q1");
});

test("of a pile of two, both out: an undo gathers them, the top on top again (T673)", () => {
  const t = table(
    `${RETRO}\nadd point "Lenteurs" --lane went-badly\nadd point "Lenteurs, encore" --lane went-badly\ngather Q4 Q5`,
  );
  t.do({ kind: "top", board: "retro", id: "Q5" }, "human");
  t.do({ kind: "ungather", board: "retro", id: "Q4" }, "human");
  expect(kinOf(t.board(), "Q5").gathered && kinOf(t.board(), "Q5").children).toEqual([]);
  t.do({ kind: "undo", board: "retro" }, "human");
  expect(shownAs(t.board(), "Q4")).toBe("Q5");
});

test("a card under the top taken out and back: the top stays the top (T673)", () => {
  const t = table(RETRO);
  t.do({ kind: "top", board: "retro", id: "Q3" }, "human");
  t.do({ kind: "ungather", board: "retro", id: "Q1" }, "human");
  t.do({ kind: "undo", board: "retro" }, "human");
  expect(shownAs(t.board(), "Q1")).toBe("Q3");
});

test("an undo and a redo of the top's taking out leave the card on top for its age unmarked (T673)", () => {
  const t = table(RETRO);
  t.do({ kind: "top", board: "retro", id: "Q1" }, "human");
  t.do({ kind: "ungather", board: "retro", id: "Q1" }, "human");
  t.do({ kind: "undo", board: "retro" }, "human");
  t.do({ kind: "redo", board: "retro" }, "human");
  expect(t.board().elements.find((e) => e.id === "Q2")?.topped).toBeUndefined();
  t.do({ kind: "gather", board: "retro", ids: ["Q1", "Q2"] });
  expect(shownAs(t.board(), "Q2")).toBe("Q1");
});

test("another's top put meanwhile: the undo still gives the card back to its pile, under that top (T673)", () => {
  const t = table(RETRO);
  t.do({ kind: "top", board: "retro", id: "Q3" }, "human");
  t.do({ kind: "ungather", board: "retro", id: "Q3" }, "human");
  t.do({ kind: "top", board: "retro", id: "Q2" }, "agent");
  t.do({ kind: "undo", board: "retro" }, "human");
  expect(t.board().elements.find((e) => e.id === "Q3")?.group).toBeDefined();
  expect(shownAs(t.board(), "Q3")).toBe("Q2");
});

test("a pile gathered into another, its top taken along: an undo gives it back its top (T674)", () => {
  const t = table(
    `${RETRO}\nadd point "Lenteurs" --lane went-badly\nadd point "Lenteurs, encore" --lane went-badly\ngather Q4 Q5`,
  );
  t.do({ kind: "top", board: "retro", id: "Q5" }, "human");
  t.do({ kind: "gather", board: "retro", ids: ["Q1", "Q4"] }, "human");
  expect(shownAs(t.board(), "Q5")).toBe("Q1");
  t.do({ kind: "undo", board: "retro" }, "human");
  expect(shownAs(t.board(), "Q4")).toBe("Q5");
  expect(shownAs(t.board(), "Q2")).toBe("Q1");
  // Redone, the two piles are one again, the oldest on top.
  t.do({ kind: "redo", board: "retro" }, "human");
  expect(shownAs(t.board(), "Q5")).toBe("Q1");
});

test("two piles gathered, the later top of the one taken along wins it back with an undo (T674)", () => {
  const t = table(
    `${RETRO}\nadd point "Lenteurs" --lane went-badly\nadd point "Lenteurs, encore" --lane went-badly\nadd point "Lenteurs, toujours" --lane went-badly\ngather Q4 Q5 Q6`,
  );
  t.do({ kind: "top", board: "retro", id: "Q6" }, "human");
  t.do({ kind: "top", board: "retro", id: "Q5" }, "human");
  t.do({ kind: "gather", board: "retro", ids: ["Q1", "Q4"] }, "human");
  t.do({ kind: "undo", board: "retro" }, "human");
  expect(shownAs(t.board(), "Q6")).toBe("Q5");
});

test("a top an undo gives back stands in no one's way: another's own top is still theirs to undo (T674)", () => {
  const t = table(
    `${RETRO}\nadd point "Lenteurs" --lane went-badly\nadd point "Lenteurs, encore" --lane went-badly\ngather Q4 Q5`,
  );
  t.do({ kind: "top", board: "retro", id: "Q5" }, "agent");
  t.do({ kind: "gather", board: "retro", ids: ["Q1", "Q4"] }, "human");
  t.do({ kind: "undo", board: "retro" }, "human");
  expect(shownAs(t.board(), "Q4")).toBe("Q5");
  t.do({ kind: "undo", board: "retro" }, "agent");
  expect(t.events.at(-1)?.event).not.toBe("UndoRefused");
  expect(shownAs(t.board(), "Q5")).toBe("Q4");
});
