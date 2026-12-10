/**
 * What the companion tells a session, kept from one hook to the next (T654): at each step, the same as a replay of
 * the whole journal tells it, for sessions that read different boards, whose reading moves on, and whose boards
 * change under them.
 */
import { expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { describeChanges } from "../../src/domain/digest.ts";
import { concerns } from "../../src/domain/sessions.ts";
import { findSession } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { T0 } from "../support.ts";

const run = (hub: Hub, text: string, actor: "human" | "agent", session?: string): void => {
  const [kind, board] = text.split(" ");
  const commands =
    kind === "follow" || kind === "unfollow"
      ? [parseCommand({ kind, boards: [board] })]
      : parseBatch(text, undefined).map(parseCommand);
  hub.dispatch(commands, { actor, session });
};

/** What a replay of the whole journal tells `session`, as the companion told it before T654. */
function whole(hub: Hub, session: string) {
  const after = findSession(hub.workspace, session)?.deliveredUpTo ?? 0;
  return describeChanges([...hub.events], after, "human", (board) => concerns(hub.workspace, session, board));
}

test("each session is told, at each step, what a replay of the whole journal tells it", () => {
  const hub = new Hub(memoryJournal(), () => new Date(T0));
  run(
    hub,
    'board new "Un" --format kanban --id un\nboard new "Deux" --format kanban --id deux',
    "agent",
    "a",
  );
  run(hub, "follow un", "agent", "a");
  run(hub, "follow deux", "agent", "b");
  // c and d follow nothing: they read the same boards, the same part of the journal, from their own points.
  for (const reader of ["c", "d"])
    hub.dispatch([parseCommand({ kind: "session-start", cwd: "/r" })], { actor: "agent", session: reader });
  const steps: [string, "human" | "agent", string?][] = [
    ['add story "Lire" --lane todo --board un', "human"],
    ['add story "Écrire" --lane todo --board deux', "human"],
    ['rename S1 "Relire" --board un', "human"],
    ["undo --board un", "human"],
    ['add story "Agent" --lane todo --board deux', "agent", "b"],
    // A session that reads another board now: its part of the journal is read anew.
    ["follow deux", "agent", "a"],
    ['add story "Plus" --lane todo --board deux', "human"],
    ["unfollow un", "agent", "a"],
    ['rename S1 "Encore" --board un', "human"],
    ['board new "Trois" --format kanban --id trois', "human"],
    ["board rm trois", "human"],
    ["undo --board trois", "human"],
    ['add story "Bouge" --lane todo --board un --alias bouge\nmove @bouge --lane doing --board un', "human"],
    ["undo --board un", "human"],
    ["redo --board un", "human"],
  ];
  for (const [text, actor, session] of steps) {
    run(hub, text, actor, session);
    for (const reader of ["a", "b", "c", "d"]) {
      expect(hub.changesFor(reader, false)).toEqual(whole(hub, reader));
      // Told, it reads on: the next step is told from there. c and d read the same boards, c on at each step.
      if (reader === "c" || text.startsWith("rename") || text.startsWith("undo"))
        hub.changesFor(reader, true);
    }
  }
});
