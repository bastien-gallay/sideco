/**
 * One author per person (T315): a gesture made through the public host carries
 * the e-mail Access signed for; one made on this machine carries none, it is the
 * owner's. The journal keeps it, `sideco show` and `sideco changes` name it,
 * and an older journal, with none, replays as it did.
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { describeBoard, describeCard } from "../../src/domain/describe.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { ORDERING, T0 } from "../support.ts";

const AMI = "ami@example.org";

function setup() {
  const journal = memoryJournal();
  const hub = new Hub(journal, () => new Date(T0));
  const run = (text: string, ctx: { actor: "human" | "agent"; author?: string; session?: string }) =>
    hub.dispatch(parseBatch(text, "commande").map(parseCommand), ctx);
  run(ORDERING, { actor: "agent", session: "s1" });
  return { hub, journal, run };
}

describe("an author per person (T315)", () => {
  test("a gesture through the door carries its author; one on this machine, none", () => {
    const { hub, run } = setup();
    run('note "Qui réserve ?" --on E1', { actor: "human", author: AMI });
    expect(hub.events.at(-1)).toMatchObject({ event: "NoteAdded", actor: "human", author: AMI });
    run('note "Le stock" --on E1', { actor: "human" });
    expect(hub.events.at(-1)).not.toHaveProperty("author");
  });

  test("`sideco show` names the author of a note, else who wrote it", () => {
    const { hub, run } = setup();
    run('note "Qui réserve ?" --on E1', { actor: "human", author: AMI });
    run('reply N1 "L\'entrepôt"', { actor: "human" });
    const board = findBoard(hub.workspace, "commande");
    if (!board) throw new Error("no board");
    expect(describeBoard(board)).toContain(`N1 by ${AMI} on E1: Qui réserve ?`);
    expect(describeBoard(board)).toContain("N2 by human: L'entrepôt");
    expect(describeCard(board, "E1")).toContain(`N1 by ${AMI}`);
  });

  test("`sideco changes` names the author of a note", () => {
    const { hub, run } = setup();
    run('note "Qui réserve ?" --on E1', { actor: "human", author: AMI });
    run('reply N1 "L\'entrepôt"', { actor: "human", author: AMI });
    const text = hub.changesFor("s1", true).text;
    expect(text).toContain(`note N1 by ${AMI} on E1: Qui réserve ?`);
    expect(text).toContain(`reply N2 by ${AMI} to N1 on E1: L'entrepôt`);
  });

  test("`sideco changes` names the author of a card's gesture; one made here, none (T469)", () => {
    const { hub, run } = setup();
    const gestures =
      'add event "Payée" --col 2\nmove E1 --col 3\nrename C1 "Valider"\ndetail P1 "Le stock"\nrm C2';
    run(gestures, { actor: "human", author: AMI });
    const told = hub
      .changesFor("s1", true)
      .text.split("\n")
      .filter((line) => /^\s+[+~−→] /.test(line));
    expect(told.length).toBe(5);
    for (const line of told) expect(line).toEndWith(` (by ${AMI})`);
    run('rename C1 "Valider la commande"', { actor: "human" });
    const here = hub.changesFor("s1", true).text;
    expect(here).toContain("Valider la commande");
    expect(here).not.toContain("(by ");
  });

  test("a journal with no author replays as before", () => {
    const { hub, journal, run } = setup();
    run('note "Le stock" --on E1', { actor: "human" });
    const again = new Hub(journal).workspace;
    expect(again).toEqual(hub.workspace);
    expect(findBoard(again, "commande")?.notes[0]).not.toHaveProperty("author");
  });
});
