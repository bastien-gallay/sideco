/**
 * The order of a sequence (T598, S371): a message moved before another takes its row, a participant moved before
 * another takes its column; the page finds where a card let go lands, and one undo puts it back.
 */
import { expect, test } from "bun:test";
import { CommandError } from "../../src/domain/commands.ts";
import { describeChanges } from "../../src/domain/digest.ts";
import { findFormat } from "../../src/domain/formats.ts";
import { nameOf } from "../../src/domain/gesture-name.ts";
import { layoutBoard, locate } from "../../src/domain/layout/index.ts";
import { orderStep } from "../../src/domain/placement.ts";
import { table } from "../support.ts";

const SIGN_IN = `
board new "Connexion" --format sequence --id connexion
add person "Client"
add container "API"
add database "Comptes"
link P1 CT1 "login"
link CT1 DB1 "lire le compte"
link CT1 P1 "jeton"
`;

const order = (t: ReturnType<typeof table>): string[] => t.board().elements.map((e) => e.id);
const move = (id: string, before?: string) => ({
  kind: "move" as const,
  board: "connexion",
  id,
  ...(before ? { before } : {}),
});

test("a message moved before another takes its row", () => {
  const t = table(SIGN_IN);
  t.do(move("M3", "M1"));
  expect(order(t)).toEqual(["P1", "CT1", "DB1", "M3", "M1", "M2"]);
});

test("a message moved with no card to go before goes last", () => {
  const t = table(SIGN_IN);
  t.do(move("M1"));
  expect(order(t)).toEqual(["P1", "CT1", "DB1", "M2", "M3", "M1"]);
});

test("a participant moved before another takes its column", () => {
  const t = table(SIGN_IN);
  t.do(move("DB1", "P1"));
  expect(order(t).slice(0, 3)).toEqual(["DB1", "P1", "CT1"]);
});

test("one undo puts the message back in its row", () => {
  const t = table(SIGN_IN);
  t.do(move("M3", "M1"));
  t.do({ kind: "undo", board: "connexion" });
  expect(order(t)).toEqual(["P1", "CT1", "DB1", "M1", "M2", "M3"]);
});

test("an undo names the move as the CLI says it", () => {
  const t = table(SIGN_IN);
  const moved = { event: "ElementMoved" as const, board: "connexion", id: "M3", col: 1, lane: "" };
  expect(nameOf(t.board(), { ...moved, before: "M1" })).toBe("move M3 --before M1");
  expect(nameOf(t.board(), moved)).toBe("move M3");
});

test("a message goes before a message, a participant before a participant; never before itself", () => {
  const t = table(SIGN_IN);
  expect(() => t.do(move("M1", "P1"))).toThrow(/P1 is not a message, like M1/);
  expect(() => t.do(move("P1", "M1"))).toThrow(/M1 is a message, not a participant like P1/);
  expect(() => t.do(move("M1", "M1"))).toThrow(CommandError);
});

test("a sequence takes no column nor lane: the order is its place", () => {
  const t = table(SIGN_IN);
  expect(() => t.do({ ...move("M1"), col: 2 })).toThrow(CommandError);
  expect(() => t.do({ ...move("M1"), lane: "doing" })).toThrow(CommandError);
});

test("a message let go above another's arrow lands before it; under the last, at the end", () => {
  const t = table(SIGN_IN);
  const scene = layoutBoard(t.board());
  const row = (id: string) => scene.cards.find((c) => c.id === id) ?? { x: 0, y: 0, w: 0, h: 0 };
  const m1 = row("M1");
  expect(locate(t.board(), m1.x, m1.y + 1, "M3")).toEqual({ kind: "order", before: "M1" });
  const m3 = row("M3");
  expect(locate(t.board(), m3.x, m3.y + m3.h + 40, "M1")).toEqual({ kind: "order", before: undefined });
});

test("a participant let go left of another's middle lands before it", () => {
  const t = table(SIGN_IN);
  const scene = layoutBoard(t.board());
  const p1 = scene.cards.find((c) => c.id === "P1") ?? { x: 0, y: 0 };
  expect(locate(t.board(), p1.x + 1, p1.y, "DB1")).toEqual({ kind: "order", before: "P1" });
});

test("a point of a sequence with no card in hand means nothing", () => {
  const t = table(SIGN_IN);
  expect(locate(t.board(), 10, 10)).toEqual({ kind: "none" });
});

test("the agent is told the order the human gave: the card a message now stands before, or the end", () => {
  const t = table(SIGN_IN);
  const mark = t.seq;
  t.script("move M3 --before M1", "human");
  expect(describeChanges(t.events, mark).text).toBe('board connexion "Connexion"\n  → M3 moved before M1');
  const again = t.seq;
  t.do(move("M3"), "human");
  expect(describeChanges(t.events, again).text).toBe('board connexion "Connexion"\n  → M3 moved to the end');
});

test("Shift and an arrow: a message up or down a row, a participant left or right a column (T598)", () => {
  const t = table(SIGN_IN);
  const format = findFormat("sequence");
  if (!format) throw new Error("no sequence");
  const step = (id: string, way: "up" | "down" | "left" | "right") => orderStep(t.board(), format, id, way);
  expect(step("M2", "up")).toEqual(move("M2", "M1"));
  expect(step("M1", "down")).toEqual(move("M1", "M3"));
  expect(step("M2", "down")).toEqual(move("M2"));
  expect(step("M1", "up")).toBeUndefined();
  expect(step("M3", "down")).toBeUndefined();
  expect(step("M1", "left")).toBeUndefined();
  expect(step("CT1", "left")).toEqual(move("CT1", "P1"));
  expect(step("P1", "right")).toEqual(move("P1", "DB1"));
  expect(step("P1", "up")).toBeUndefined();
});
