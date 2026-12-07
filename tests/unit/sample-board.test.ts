/**
 * The sample board of the empty home page (T529): an event storming of ordering a coffee, made in one batch by the
 * human's click, whose notes say what to try.
 */
import { expect, test } from "bun:test";
import { SAMPLE_TITLE, sampleBoard } from "../../src/domain/sample-board.ts";
import { Table } from "../support.ts";

const made = (): Table => {
  const table = new Table();
  for (const command of sampleBoard("coffee")) table.do(command, "human");
  return table;
};

test("the sample is a small event storming of ordering a coffee, on the board it is given", () => {
  const board = made().board("coffee");
  expect(board.title).toBe(SAMPLE_TITLE);
  expect(board.format).toBe("event-storming");
  expect(board.elements.map((e) => e.type)).toEqual([
    "actor",
    "command",
    "event",
    "policy",
    "event",
    "hotspot",
  ]);
});

test("its cards follow each other by links, the hotspot left open", () => {
  const board = made().board("coffee");
  expect(board.edges).toHaveLength(4);
  const hotspot = board.elements.find((e) => e.type === "hotspot");
  expect(board.edges.some((edge) => edge.src === hotspot?.id || edge.dst === hotspot?.id)).toBe(false);
});

test("two open notes say what to try, one of them how to hand the turn to Claude", () => {
  const notes = made()
    .board("coffee")
    .notes.filter((n) => !n.thread && !n.resolved);
  expect(notes).toHaveLength(2);
  expect(notes.some((n) => n.text.includes("Send to Claude"))).toBe(true);
});
