/**
 * Budgets counted, not timed (T591, S497): what a paint and a hook cost is the number of events they replay, the
 * same on any machine. A clock says a page is slow once it is; a count says it the commit it starts to be.
 *
 * 1. A paint with no new event replays nothing.
 * 2. A resize or a scroll, which paint again with no new event, does not work the digest out again (T588).
 * 3. A hook, on a companion already up, reads no journal (T570), and what Claude is told after it replays only
 *    what the hook added (T654).
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { countFrom } from "../../src/domain/counted.ts";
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

/** A reader who has read all but the last fifty events. */
const behind = (t: ReturnType<typeof heavy>) => read(t.events[t.events.length - 50]?.seq ?? 0);

describe("the page's paint (budgets 1 and 2)", () => {
  test("a paint with no new event replays nothing, however long the journal", () => {
    const t = heavy();
    const session = behind(t);
    pendingChanges(t.events, session);
    const spent = countFrom();
    // A resize, a scroll, a panel easing open: each paints again, nothing new arrived.
    for (let paint = 0; paint < 60; paint++) pendingChanges(t.events, session);
    expect(spent()).toEqual({ stepped: 0, applied: 0 });
  });

  test("an event that arrives costs a step or so, not the journal", () => {
    const t = heavy();
    const session = behind(t);
    pendingChanges(t.events, session);
    t.script('add story "Encore" --lane todo', "agent");
    const spent = countFrom();
    pendingChanges(t.events, session);
    expect(spent().stepped).toBeLessThanOrEqual(2);
  });

  test("a journal paints replayed once, not once a paint", () => {
    const t = heavy();
    const session = behind(t);
    pendingChanges([...t.events], session);
    const spent = countFrom();
    for (let paint = 0; paint < 10; paint++) pendingChanges(t.events, session);
    expect(spent().stepped).toBeLessThanOrEqual(t.events.length);
  });
});

describe("a hook on a companion already up (budget 3)", () => {
  let dir = "";
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "sideco-budget-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  /** A companion on a journal of some weight, that counts how often it reads it. */
  function companion(): { hub: Hub; loads: () => number } {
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
    return { hub: new Hub(journal), loads: () => loads };
  }

  /** The batches a turn's hooks send, as src/cli/hook.ts sends them. */
  const TURN = [
    [{ kind: "session-start", cwd: "/repo" }],
    [
      { kind: "name-session", name: "Un tour" },
      { kind: "prompt", text: "un tour" },
    ],
    [{ kind: "tool-start", call: "c1", tool: "Bash", summary: "ls" }],
    [
      { kind: "tool-finish", call: "c1", ok: true },
      { kind: "todos", todos: [{ text: "Lire", status: "in_progress" }] },
    ],
    [{ kind: "turn-end" }],
  ];

  test("reads no journal, and applies only what it adds", () => {
    const { hub, loads } = companion();
    expect(loads()).toBe(1);
    const spent = countFrom();
    for (const batch of TURN) hub.dispatch(batch as never, { actor: "agent", session: "s1" });
    expect(loads()).toBe(1);
    // A hook's events are applied, a few each: the journal, hundreds of events, is not replayed.
    expect(spent()).toEqual({ stepped: 0, applied: expect.any(Number) });
    expect(spent().applied).toBeLessThanOrEqual(TURN.flat().length * 3);
  });

  // UserPromptSubmit and PostToolUse then ask what Claude is told: at each tool call, so not the journal again (T654).
  test("what Claude is told after a hook replays only what the hook added (T654)", () => {
    const { hub } = companion();
    const at = { actor: "agent", session: "s1" } as const;
    hub.dispatch([{ kind: "session-start", cwd: "/repo" }] as never, at);
    /** A tool call, as hook.ts makes it: started, finished, then what Claude is told, its reading moved on. */
    const tool = (call: string) => {
      hub.dispatch([{ kind: "tool-start", call, tool: "Bash", summary: "ls" }] as never, at);
      hub.dispatch([{ kind: "tool-finish", call, ok: true }] as never, at);
      hub.changesFor("s1", true);
    };
    // A session's first hooks fold the journal: from the start, then on to what its first reading told it.
    hub.dispatch([{ kind: "prompt", text: "un tour" }] as never, at);
    hub.changesFor("s1", false);
    tool("a");
    tool("b");
    const spent = countFrom();
    for (let k = 1; k <= 20; k++) tool(`c${k}`);
    // Then a few steps a call, over what it added: not the hundreds of events before, at each call.
    expect(spent().stepped).toBeLessThanOrEqual(20 * 3);
  });

  test("three sessions on the same boards each go on from their own reading (T654)", () => {
    const { hub } = companion();
    const sessions = ["a", "b", "c"];
    const tool = (session: string, call: string) => {
      const at = { actor: "agent", session } as const;
      hub.dispatch([{ kind: "tool-start", call, tool: "Bash", summary: "ls" }] as never, at);
      hub.dispatch([{ kind: "tool-finish", call, ok: true }] as never, at);
      hub.changesFor(session, true);
    };
    for (const session of sessions) {
      hub.dispatch([{ kind: "session-start", cwd: "/repo" }] as never, { actor: "agent", session });
      hub.changesFor(session, false);
    }
    for (const round of [1, 2]) for (const session of sessions) tool(session, `w${round}`);
    const spent = countFrom();
    for (let k = 1; k <= 10; k++) for (const session of sessions) tool(session, `c${k}`);
    expect(spent().stepped).toBeLessThanOrEqual(30 * 10);
  });
});
