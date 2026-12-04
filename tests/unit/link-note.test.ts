/**
 * A note on a link (T333): it speaks of the relation between two cards, and
 * names the link by its pair. It follows the link when a card is renumbered,
 * when the link is reversed or one of its ends moved, and leaves the display
 * with it.
 */
import { describe, expect, test } from "bun:test";
import { CommandError } from "../../src/domain/commands.ts";
import { describeBoard } from "../../src/domain/describe.ts";
import { discussions } from "../../src/web/discussions.ts";
import { ORDERING, type Table, table } from "../support.ts";

const notes = (t: Table) => t.board().notes;
const undo = (t: Table) => t.do({ kind: "undo", board: "commande" }, "agent");

describe("a note on a link (T333)", () => {
  test("names the link by its pair: no card is its target", () => {
    const t = table(ORDERING).script('note "Pourquoi passer par E1 ?" --on C1>E1');
    expect(notes(t).at(-1)).toMatchObject({ link: { src: "C1", dst: "E1" }, target: undefined });
    expect(t.events.at(-1)).toMatchObject({ event: "NoteAdded", link: { src: "C1", dst: "E1" } });
  });

  test("is refused on two cards no link joins, and the wrong way round of a link with a direction", () => {
    expect(() => table(ORDERING).script('note "?" --on C1>R1')).toThrow(CommandError);
    expect(() => table(ORDERING).script('note "?" --on E1>C1')).toThrow(/no link E1 → C1/);
  });

  test("finds a link without a direction either way round, under the pair the link keeps", () => {
    const t = table(ORDERING).script("link C1 R1 --undirected").script('note "Liés ?" --on R1>C1');
    expect(notes(t).at(-1)?.link).toEqual({ src: "C1", dst: "R1" });
  });

  test("a reply speaks of the same link", () => {
    const t = table(ORDERING).script('note "?" --on C1>E1');
    const first = notes(t).at(-1)?.id ?? "";
    t.script(`reply ${first} "Parce que."`);
    expect(notes(t).at(-1)).toMatchObject({ thread: first, link: { src: "C1", dst: "E1" } });
  });

  test("follows a card renumbered", () => {
    const t = table(ORDERING).script('note "?" --on C1>E1').script("renumber C1 C9");
    expect(notes(t).at(-1)?.link).toEqual({ src: "C9", dst: "E1" });
  });

  test("follows the link reversed, and one undo brings both back", () => {
    const t = table(ORDERING).script('note "?" --on C1>E1').script("reverse C1 E1");
    expect(notes(t).at(-1)?.link).toEqual({ src: "E1", dst: "C1" });
    undo(t);
    expect(t.board().edges.some((e) => e.src === "C1" && e.dst === "E1")).toBe(true);
    expect(notes(t).at(-1)?.link).toEqual({ src: "C1", dst: "E1" });
  });

  test("follows an end of the link moved", () => {
    const t = table(ORDERING).script('note "?" --on C1>E1').script("relink C1 E1 --to R1");
    expect(notes(t).at(-1)?.link).toEqual({ src: "C1", dst: "R1" });
    undo(t);
    expect(notes(t).at(-1)?.link).toEqual({ src: "C1", dst: "E1" });
  });

  test("a link without notes is reversed with no word of notes", () => {
    const t = table(ORDERING).script("reverse C1 E1");
    expect(t.events.some((e) => e.event === "LinkNotesMoved")).toBe(false);
  });

  test("show lists it under its link; the link gone, among the open notes, said so; an undo puts it back under it", () => {
    const t = table(ORDERING).script('note "Pourquoi ?" --on C1>E1');
    const id = notes(t).at(-1)?.id ?? "";
    const said = () => describeBoard(t.board());
    const under = new RegExp(`  C1 -> E1\\n    ${id} by agent: Pourquoi \\?`);
    expect(said()).toMatch(under);
    t.script("unlink C1 E1");
    // An open question never leaves in silence (T437).
    expect(said()).toContain(`open notes\n  ${id} by agent on a removed link C1>E1: Pourquoi ?`);
    expect(notes(t).find((n) => n.id === id)?.resolved).toBe(false);
    undo(t);
    expect(said()).toMatch(under);
    expect(said()).not.toContain("removed link");
  });

  test("the page's Notes tab shows it as a removed card's, while its link is gone (T437)", () => {
    const t = table(ORDERING).script('note "Pourquoi ?" --on C1>E1').script("unlink C1 E1");
    expect(discussions(t.board()).at(-1)?.on).toEqual({ id: "C1>E1", label: undefined });
  });

  test("show --notes says it too, by its pair, and whether its link is gone", () => {
    const t = table(ORDERING).script('note "Pourquoi ?" --on C1>E1');
    const id = notes(t).at(-1)?.id ?? "";
    expect(describeBoard(t.board(), { notes: true })).toContain(`  ${id} by agent on C1>E1: Pourquoi ?`);
    t.script("unlink C1 E1");
    expect(describeBoard(t.board(), { notes: true })).toContain(
      `  ${id} by agent on a removed link C1>E1: Pourquoi ?`,
    );
  });
});
