/**
 * The backlog's limits: T counts the tasks that enter To do on active days,
 * N = floor(T / 2) + 1, and Next holds N × M, M the active days of the last ten.
 */
import { describe, expect, test } from "bun:test";
import { limits } from "../../scripts/wip-limits.ts";

const at = (day: string) => `${day}T12:00:00`;
const add = (id: string, day: string, lane = "todo", type = "task") => ({
  ts: new Date(at(day)).toISOString(),
  event: "ElementAdded",
  board: "backlog",
  id,
  type,
  lane,
});
const move = (id: string, day: string, lane: string) => ({
  ts: new Date(at(day)).toISOString(),
  event: "ElementMoved",
  board: "backlog",
  id,
  lane,
});

describe("wip limits", () => {
  test("T is the median of the tasks entering To do per active day", () => {
    const events = [
      add("T1", "2026-12-01"),
      add("T2", "2026-12-01"),
      add("T3", "2026-12-01"),
      add("T4", "2026-12-01"),
      add("T5", "2026-12-02", "lane-1"),
      move("T5", "2026-12-02", "todo"),
      add("S1", "2026-12-02", "todo", "story"),
      move("T1", "2026-12-02", "done"),
      add("T6", "2026-12-03"),
      add("T7", "2026-11-30", "todo", "task"),
    ];
    const r = limits(events, ["2026-12-01", "2026-12-02", "2026-12-02", "2026-12-03"], "2026-12-03");
    expect(r.entered).toEqual([4, 1, 1]);
    expect(r.t).toBe(1);
    expect(r.n).toBe(1);
    expect(r.m).toBe(3);
    expect(r.next).toBe(3);
    expect(r.lanes).toEqual({ todo: 7, done: 1 });
  });

  test("a task removed from To do and brought back does not enter it again", () => {
    const day = new Date(at("2026-12-02")).toISOString();
    const events = [
      add("T1", "2026-12-02"),
      { ts: day, event: "ElementRemoved", board: "backlog", id: "T1" },
      { ts: day, event: "ElementRestored", board: "backlog", id: "T1", type: "task", lane: "todo" },
    ];
    expect(limits(events, ["2026-12-02"], "2026-12-02").entered).toEqual([1]);
  });

  test("M counts only the active days of the last ten calendar days", () => {
    const r = limits([], ["2026-11-01", "2026-11-25", "2026-12-02"], "2026-12-02");
    expect(r.activeDays).toEqual(["2026-11-01", "2026-11-25", "2026-12-02"]);
    expect(r.m).toBe(2);
    expect(r.n).toBe(1);
  });
});
