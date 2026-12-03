/** What the page says, in a system notification, when Claude points or hands over while it is hidden (T379). */
import { expect, test } from "bun:test";
import { TELL_WORDS, toTell } from "../../src/web/focus-tell.ts";
import { table } from "../support.ts";

const ws = table(
  'board new "Commande" --id commande\nadd event "Commande payée par le client au guichet du magasin" --col 1\nadd event "Livrée" --col 1',
).ws;
const at = { seq: 9, ts: "t", actor: "agent" as const };
const fr = TELL_WORDS.fr;

test("Claude points at one card: its title, the reason below, the card opened by a click", () => {
  const told = toTell(
    { ...at, event: "FocusSet", board: "commande", ids: ["E2"], reason: "Qui livre ?" },
    ws,
    fr,
  );
  expect(told).toEqual({
    title: "Claude pointe « Livrée »",
    body: "Qui livre ?",
    board: "commande",
    card: "E2",
  });
});

test("several cards are counted, and the title stays on one line", () => {
  const two = toTell({ ...at, event: "FocusSet", board: "commande", ids: ["E1", "E2"] }, ws, TELL_WORDS.en);
  expect(two).toEqual({
    title: "Claude points at 2 cards",
    body: undefined,
    board: "commande",
    card: undefined,
  });
  const long = toTell({ ...at, event: "FocusSet", board: "commande", ids: ["E1"] }, ws, fr);
  expect(long?.title.length).toBeLessThanOrEqual(60);
  expect(long?.title.endsWith("… »")).toBe(true);
  expect(long?.title.includes("\n")).toBe(false);
});

test("Claude hands over: the question below", () => {
  const told = toTell(
    { ...at, event: "TurnPassed", board: "commande", to: "human", message: "Qui réserve ?" },
    ws,
    fr,
  );
  expect(told).toEqual({
    title: "Claude te passe la main",
    body: "Qui réserve ?",
    board: "commande",
    card: undefined,
  });
});

test("nothing for the human's own gestures, a focus lifted, or a turn passed to an agent", () => {
  expect(
    toTell({ ...at, actor: "human", event: "FocusSet", board: "commande", ids: ["E1"] }, ws, fr),
  ).toBeUndefined();
  expect(toTell({ ...at, event: "FocusSet", board: "commande", ids: [] }, ws, fr)).toBeUndefined();
  expect(toTell({ ...at, event: "TurnPassed", board: "commande", to: "agent" }, ws, fr)).toBeUndefined();
  expect(toTell({ ...at, event: "BoardRetitled", board: "commande", title: "X" }, ws, fr)).toBeUndefined();
});
