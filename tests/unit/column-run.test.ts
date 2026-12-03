/**
 * A run of columns moved in one gesture reads as one line (T425): the journal
 * keeps one ColumnMoved per column (D1 of T416), the reading gathers them.
 */
import { describe, expect, test } from "bun:test";
import { columnRunAt, passedInRun } from "../../src/domain/column-run.ts";
import { describeMoment } from "../../src/web/event-words.ts";
import { historyStops } from "../../src/web/view.ts";
import { ORDERING, table } from "../support.ts";

/** Five steps, each holding a card. */
const FIVE = `${ORDERING}add event "Livrée" --col 3\nadd event "Payée" --col 4\nadd event "Close" --col 5\n`;

const last = (script: string, actor: "human" | "agent" = "human") => {
  const t = table(FIVE).script(script, actor);
  return { events: t.events, at: t.events.length - 1 };
};

describe("a run of columns moved in one gesture", () => {
  test("to the left: the run, and the column it now starts at", () => {
    const { events, at } = last("move-col 4-5 2");
    expect(columnRunAt(events, at)).toEqual({ from: 4, last: 5, to: 2 });
  });

  test("to the right: the same, though each event names the run's first column", () => {
    const { events, at } = last("move-col 1-3 3");
    expect(columnRunAt(events, at)).toEqual({ from: 1, last: 3, to: 3 });
  });

  test("one column moved is no run", () => {
    const { events, at } = last("move-col 1 3");
    expect(columnRunAt(events, at)).toBeUndefined();
  });

  test("History stops once, at its last event", () => {
    const { events, at } = last("move-col 4-5 2");
    expect(passedInRun(events, at - 1)).toBe(true);
    expect(passedInRun(events, at)).toBe(false);
    const stops = historyStops(events);
    expect(stops).toContain(events[at]?.seq ?? -1);
    expect(stops).not.toContain(events[at - 1]?.seq ?? -1);
  });

  test("and says it in one line, in each language", () => {
    const { events, at } = last("move-col 4-5 2");
    const e = events[at];
    if (!e) throw new Error("no event");
    expect(describeMoment(events, e)).toBe("You move columns 4 to 5 to 2");
    expect(describeMoment(events, e, "fr")).toBe("Tu déplaces les colonnes 4 à 5 en 2");
    const right = last("move-col 1-3 3", "agent");
    const r = right.events[right.at];
    if (!r) throw new Error("no event");
    expect(describeMoment(right.events, r, "fr")).toBe("Claude déplace les colonnes 1 à 3 en 3");
  });

  test("a column moved alone keeps its own words", () => {
    const { events, at } = last("move-col 1 3");
    const e = events[at];
    if (!e) throw new Error("no event");
    expect(describeMoment(events, e)).toBe("You move column 1 to 3");
  });
});
