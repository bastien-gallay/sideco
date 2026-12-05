/**
 * The page names who wrote through the public host (T472): a note and its
 * replies by the part of the e-mail before its @, the history by the same, and
 * the agent is told who is writing (in share.test.ts, where Access says it). Without an author, as before: "You", "Toi".
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { type Command, parseCommand } from "../../src/domain/commands.ts";
import type { Recorded } from "../../src/domain/events.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { discussions } from "../../src/web/discussions.ts";
import { describeEvent } from "../../src/web/event-words.ts";
import { personOf } from "../../src/web/person.ts";
import { T0 } from "../support.ts";

const AMI = "ami@example.org";
const batch = (script: string): Command[] => parseBatch(script, "sprint").map(parseCommand);

function setup() {
  const hub = new Hub(memoryJournal(), () => new Date(T0));
  hub.dispatch(batch('board new "Sprint" --format kanban --id sprint\nadd task "Écrire" --lane todo'), {
    actor: "human",
  });
  hub.dispatch(batch('note "Qui publie ?" --on T1'), { actor: "human", author: AMI });
  hub.dispatch(batch('reply N1 "Moi"'), { actor: "human" });
  return hub;
}

const last = (hub: Hub): Recorded => {
  const event = hub.events.at(-1);
  if (!event) throw new Error("no event");
  return event;
};

describe("who wrote, in the page (T472)", () => {
  test("a person is named by their e-mail before its @", () => {
    expect(personOf(AMI)).toBe("ami");
    expect(personOf("odd")).toBe("odd");
  });

  test("a note carries its author; a reply without one is the owner's", () => {
    const board = findBoard(setup().workspace, "sprint");
    if (!board) throw new Error("no board");
    const [discussion] = discussions(board);
    expect(discussion?.notes.map((n) => [n.by, n.author])).toEqual([
      ["human", AMI],
      ["human", undefined],
    ]);
  });

  test("the history names the person who made a gesture", () => {
    const hub = setup();
    hub.dispatch(batch('rename T1 "Relire"'), { actor: "human", author: AMI });
    expect(describeEvent(last(hub), "en")).toBe("ami renames T1 to “Relire”");
    expect(describeEvent(last(hub), "fr")).toBe("ami renomme T1 en « Relire »");
    hub.dispatch(batch('rename T1 "Publier"'), { actor: "human" });
    expect(describeEvent(last(hub), "en")).toBe("You rename T1 to “Publier”");
    // A person hands the turn back to another: named, not "you keep it".
    hub.dispatch(batch('pass --to human "À toi"'), { actor: "human", author: AMI });
    expect(describeEvent(last(hub), "en")).toBe("ami passes you the turn: À toi");
    expect(describeEvent(last(hub), "fr")).toBe("ami te rend la main : À toi");
  });
});
