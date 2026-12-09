/**
 * The page asks what Claude would be told at each paint, and a panel sliding
 * open paints at each frame (T588). The journal up to what Claude has read is
 * folded once; a paint with no new event replays nothing, and an event that
 * arrives is told as a replay of the whole journal tells it.
 */
import { describe, expect, test } from "bun:test";
import { describeChanges } from "../../src/domain/digest.ts";
import type { Recorded } from "../../src/domain/events.ts";
import type { Session } from "../../src/domain/sessions.ts";
import { pendingChanges } from "../../src/web/pending.ts";
import { KANBAN, ORDERING, table } from "../support.ts";

const read = (deliveredUpTo: number) => ({ id: "s", deliveredUpTo }) as Session;

/** What a replay of the whole journal tells: a copy, so nothing kept from an earlier call is used. */
const whole = (events: readonly Recorded[], session: Session) =>
  describeChanges([...events], session.deliveredUpTo);

test("a paint with no new event gets the same digest, not one replayed again", () => {
  const t = table(`${KANBAN}\nadd story "Lire" --lane todo`);
  const session = read(2);
  const first = pendingChanges(t.events, session);
  expect(pendingChanges(t.events, session)).toBe(first);
});

describe("each event that arrives is told as a replay of the whole journal tells it", () => {
  const gestures = [
    'add story "Lire" --lane todo',
    'rename S1 "Relire"',
    'add story "Écrire" --lane todo',
    "rm S2",
    // An undo cancels out a change already told: the fold goes back to what the reader knows.
    "undo",
    "redo",
    'board new "Autre" --format kanban --id autre',
    "board rm autre",
    "undo",
  ];

  test("gesture by gesture, the page asking after each", () => {
    const t = table(KANBAN);
    const session = read(t.events.at(-1)?.seq ?? 0);
    for (const gesture of gestures) {
      t.script(gesture, "human");
      expect(pendingChanges(t.events, session)).toEqual(whole(t.events, session));
    }
  });

  test("a run of columns moved, its events arriving one by one", () => {
    const t = table(`${ORDERING}\nadd event "Livrée" --col 3`);
    const session = read(t.events.at(-1)?.seq ?? 0);
    t.script("move-col 1-2 2", "human");
    const arriving: Recorded[] = [];
    for (const event of t.events) {
      arriving.push(event);
      if (event.seq > session.deliveredUpTo) pendingChanges(arriving, session);
    }
    expect(pendingChanges(arriving, session)).toEqual(whole(t.events, session));
  });
});

test("an empty journal, while the past is fetched, tells nothing and keeps the digest told before", () => {
  const t = table(`${KANBAN}\nadd story "Lire" --lane todo`);
  const session = read(2);
  const told = pendingChanges(t.events, session);
  expect(pendingChanges([], session).count).toBe(0);
  expect(pendingChanges(t.events, session)).toBe(told);
});

test("a journal replaced, a session that reads on, and more sessions than kept: each told as a whole replay", () => {
  const t = table(KANBAN);
  const start = t.events.at(-1)?.seq ?? 0;
  t.script('add story "Lire" --lane todo', "human");
  t.script('rename S1 "Relire"', "human");
  const sessions = [0, 1, 2, 3, 4, 5].map((k) => read(start + k));
  for (const session of sessions) expect(pendingChanges(t.events, session)).toEqual(whole(t.events, session));
  // The past prepended, or a journal fetched again: another array.
  const again = [...t.events];
  for (const session of sessions) expect(pendingChanges(again, session)).toEqual(whole(again, session));
  t.script('add story "Écrire" --lane todo', "human");
  const first = sessions[0] ?? read(0);
  expect(pendingChanges(t.events, first)).toEqual(whole(t.events, first));
});
