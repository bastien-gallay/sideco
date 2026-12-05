/**
 * The words of the page at several (T477): a card keeps who added it, the
 * question before an Undo names who changed the gesture since, and a guest
 * reads what waits for the owner as the owner's.
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { type Command, parseCommand } from "../../src/domain/commands.ts";
import { findBoard, findElement } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { cardFacts } from "../../src/web/card-facts.ts";
import { awaitsFor, turnFor } from "../../src/web/owners-words.ts";
import { askWords } from "../../src/web/undo-words.ts";
import { T0 } from "../support.ts";

const AMI = "ami@example.org";
const NOW = new Date(T0);
const OWNER = { trail: "human" };
const GUEST = { trail: AMI, owner: "moi" };
const batch = (script: string): Command[] => parseBatch(script, "sprint").map(parseCommand);

function setup() {
  const hub = new Hub(memoryJournal(), () => new Date(T0));
  hub.dispatch(batch('board new "Sprint" --format kanban --id sprint\nadd task "Mien" --lane todo'), {
    actor: "human",
  });
  hub.dispatch(batch('add task "Sien" --lane todo'), { actor: "human", author: AMI });
  const board = () => {
    const found = findBoard(hub.workspace, "sprint");
    if (!found) throw new Error("no board");
    return found;
  };
  return { hub, board };
}

describe("who added a card, for each reader (T477)", () => {
  test("a card keeps the person who added it, through a removal undone", () => {
    const { hub, board } = setup();
    expect(findElement(board(), "T2")?.author).toBe(AMI);
    hub.dispatch(batch("rm T2"), { actor: "human", author: AMI });
    hub.dispatch([parseCommand({ kind: "undo", board: "sprint" })], { actor: "human", author: AMI });
    expect(findElement(board(), "T2")?.author).toBe(AMI);
  });

  test("its facts say you, a person, or the owner, as the reader is", () => {
    const { hub, board } = setup();
    const facts = (id: string, reader: { trail: string; owner?: string }) =>
      cardFacts(board(), id, hub.events, "fr", NOW, reader);
    expect(facts("T1", OWNER)).toBe("Ajoutée par toi");
    expect(facts("T2", OWNER)).toBe("Ajoutée par ami");
    expect(facts("T2", GUEST)).toBe("Ajoutée par toi");
    expect(facts("T1", GUEST)).toBe("Ajoutée par moi");
    expect(facts("T1", { trail: AMI })).toBe("Ajoutée par le propriétaire");
    hub.dispatch(batch('rename T1 "Relu"'), { actor: "human", author: AMI });
    expect(cardFacts(board(), "T1", hub.events, "en", NOW, OWNER)).toMatch(
      /^Added by you · changed by ami at/,
    );
  });
});

describe("the question before an Undo names who changed it since (T477)", () => {
  test("Claude, a person, or the owner", () => {
    expect(askWords("en", { actor: "agent" }, OWNER).question).toBe("Claude changed it since. Undo anyway?");
    const byAmi = askWords("fr", { actor: "human", author: AMI }, OWNER);
    expect(byAmi.question).toBe("ami l'a changé depuis. Annuler quand même ?");
    expect(byAmi.keep).toBe("Garder le changement de ami");
    const byOwner = askWords("fr", { actor: "human" }, { trail: AMI });
    expect(byOwner.question).toBe("Le propriétaire l'a changé depuis. Annuler quand même ?");
    expect(byOwner.keep).toBe("Garder le changement du propriétaire");
    expect(askWords("en", { actor: "human" }, GUEST).keep).toBe("Keep moi's change");
  });
});

describe("what waits for the owner, as a guest reads it (T477)", () => {
  test("the owner's turn and answer, by name when the share gives one", () => {
    expect(turnFor("fr", OWNER, "À toi")).toBe("À toi");
    expect(turnFor("fr", GUEST, "À toi")).toBe("Au tour de moi");
    expect(turnFor("en", { trail: AMI }, "Your turn")).toBe("The owner's turn");
    expect(awaitsFor("fr", GUEST, "Attend ta réponse")).toBe("Attend la réponse de moi");
    // The owner come through the door reads their own.
    expect(awaitsFor("fr", { trail: "moi@example.org", owns: true }, "Attend ta réponse")).toBe(
      "Attend ta réponse",
    );
  });
});
