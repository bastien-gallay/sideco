/**
 * The page names who wrote through the public host (T472): a note and its
 * replies by the part of the e-mail before its @, the history by the same, and
 * the agent is told who is writing (in share.test.ts, where Access says it). Without an author, as before: "You", "Toi".
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { type Command, parseCommand } from "../../src/domain/commands.ts";
import type { Recorded } from "../../src/domain/events.ts";
import { personOf } from "../../src/domain/person.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { discussions } from "../../src/web/discussions.ts";
import { describeEvent } from "../../src/web/event-words.ts";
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

  test("each reader reads « Tu » for their own gestures, the others by name (T474)", () => {
    const hub = setup();
    hub.dispatch(batch('rename T1 "Relire"'), { actor: "human", author: AMI });
    const guests = last(hub);
    hub.dispatch(batch('rename T1 "Publier"'), { actor: "human" });
    const owners = last(hub);
    const guest = { trail: AMI, owner: "moi" };
    expect(describeEvent(guests, "en", undefined, guest)).toBe("You rename T1 to “Relire”");
    expect(describeEvent(guests, "fr", undefined, guest)).toBe("Tu renommes T1 en « Relire »");
    expect(describeEvent(owners, "en", undefined, guest)).toBe("moi renames T1 to “Publier”");
    // Shared without --owner, the owner has no name the guest may read.
    expect(describeEvent(owners, "fr", undefined, { trail: AMI })).toBe(
      "Le propriétaire renomme T1 en « Publier »",
    );
    // The owner come through the door reads what they did on this machine as theirs.
    const away = { trail: "moi@example.org", owner: "moi", owns: true };
    expect(describeEvent(owners, "fr", undefined, away)).toBe("Tu renommes T1 en « Publier »");
    expect(describeEvent(guests, "fr", undefined, away)).toBe("ami renomme T1 en « Relire »");
    // The owner reads as before.
    expect(describeEvent(owners, "fr", undefined, { trail: "human" })).toBe("Tu renommes T1 en « Publier »");
  });

  test("a refused undo names the person who changed the gesture since (T474)", () => {
    const hub = setup();
    hub.dispatch(batch('rename T1 "Relire"'), { actor: "human" });
    hub.dispatch(batch('rename T1 "Publier"'), { actor: "human", author: AMI });
    // The undo is refused, and journaled as refused.
    expect(() => hub.dispatch([parseCommand({ kind: "undo", board: "sprint" })], { actor: "human" })).toThrow(
      "changed since by ami@example.org",
    );
    const refused = last(hub);
    expect(refused.event).toBe("UndoRefused");
    expect(describeEvent(refused, "en", undefined, { trail: "human" })).toBe(
      "Your undo is refused: changed since by ami",
    );
    expect(describeEvent(refused, "fr", undefined, { trail: AMI, owner: "moi" })).toBe(
      "L'annulation de moi est refusée : changé depuis par toi",
    );
  });
});
