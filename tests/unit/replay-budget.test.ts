/**
 * Budgets counted, not timed (T591, S497): what a paint and a hook cost is the number of events they replay, the
 * same on any machine. A clock says a page is slow once it is; a count says it the commit it starts to be.
 *
 * 1. A paint with no new event replays nothing.
 * 2. A resize or a scroll, which paint again with no new event, does not work the digest out again (T588).
 * 3. A hook, on a companion already up, reads no journal and replays only what it adds (T570).
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { counted, resetCounted } from "../../src/domain/counted.ts";
import type { Session } from "../../src/domain/sessions.ts";
import { Hub, type Journal } from "../../src/server/hub.ts";
import { openJournal } from "../../src/server/journal.ts";
import { pendingChanges } from "../../src/web/pending.ts";
import { KANBAN, table } from "../support.ts";

const read = (deliveredUpTo: number) => ({ id: "s", deliveredUpTo }) as Session;

/** A journal of some weight: a kanban, then many gestures on it. */
function heavy(gestures = 400) {
  const t = table(KANBAN);
  for (let k = 0; k < gestures; k++)
    t.script(`add story "Carte ${k}" --lane todo`, k % 2 ? "human" : "agent");
  return t;
}

describe("the page's paint (budgets 1 and 2)", () => {
  test("a paint with no new event replays nothing, however long the journal", () => {
    const t = heavy();
    const session = read(t.events[t.events.length - 50]?.seq ?? 0);
    pendingChanges(t.events, session);
    resetCounted();
    // A resize, a scroll, a panel easing open: each paints again, nothing new arrived.
    for (let paint = 0; paint < 60; paint++) pendingChanges(t.events, session);
    expect(counted.stepped).toBe(0);
    expect(counted.applied).toBe(0);
  });

  test("an event that arrives costs a step or so, not the journal", () => {
    const t = heavy();
    const session = read(t.events[t.events.length - 50]?.seq ?? 0);
    pendingChanges(t.events, session);
    t.script('add story "Encore" --lane todo', "agent");
    resetCounted();
    pendingChanges(t.events, session);
    expect(counted.stepped).toBeLessThanOrEqual(2);
  });

  test("the first paint replays the journal once, not once a paint", () => {
    const t = heavy();
    const session = read(t.events[t.events.length - 50]?.seq ?? 0);
    resetCounted();
    for (let paint = 0; paint < 10; paint++) pendingChanges([...t.events], session);
    // Each array is another journal, fetched again: then, and only then, it is replayed whole.
    expect(counted.stepped).toBe(10 * t.events.length);
    resetCounted();
    const kept = t.events;
    for (let paint = 0; paint < 10; paint++) pendingChanges(kept, session);
    expect(counted.stepped).toBe(t.events.length);
  });
});

describe("a hook on a companion already up (budget 3)", () => {
  let dir = "";
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "sideco-budget-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test("reads no journal, and replays only what it adds", () => {
    openJournal(dir).append(heavy().journal);
    const disk = openJournal(dir);
    let loads = 0;
    const journal: Journal = {
      ...disk,
      load: () => {
        loads++;
        return disk.load();
      },
    };
    const hub = new Hub(journal);
    expect(loads).toBe(1);
    const at = { actor: "agent", session: "s1" } as const;
    const hooks = [
      { kind: "session-start", cwd: "/repo" },
      { kind: "prompt", text: "un tour" },
      { kind: "tool-start", call: "c1", tool: "Bash", summary: "ls" },
      { kind: "tool-finish", call: "c1", ok: true },
      { kind: "turn-end" },
    ];
    resetCounted();
    for (const hook of hooks) hub.dispatch([hook] as never, at);
    expect(loads).toBe(1);
    // A hook's events are applied, a few each: the journal, hundreds of events, is not replayed.
    expect(counted.applied).toBeLessThanOrEqual(hooks.length * 3);
    expect(counted.stepped).toBe(0);
  });
});
