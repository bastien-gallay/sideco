/**
 * A card put on a link inside a frame (T685, after the review of T683): when both ends are in the same frame,
 * the new card is attached to it in the same gesture, one undo; in two frames, in none, and the answer says so.
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { betweenFrames } from "../../src/domain/between.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { T0, table } from "../support.ts";

const SHOP = `board new "Boutique" --format c4-container --id boutique
add person "Client"
add system "Boutique en ligne"
add container "Site web" --from P1 --edge "visite"
add container "API" --from CT1 --edge "appelle"
attach CT1 Y1
attach CT2 Y1`;

/** The shop with a second frame, Paiement (Y2), holding CT3, linked from CT2. */
const TWO = `${SHOP}
add system "Paiement"
add container "Caisse" --from CT2 --edge "paie par"
attach CT3 Y2`;

const parentOf = (t: ReturnType<typeof table>, label: string) =>
  t.board().elements.find((e) => e.label === label)?.parent;

const putOn = (label: string, src: string, dst: string) =>
  parseCommand({ kind: "add", board: "boutique", type: "container", label, between: { src, dst } });

describe("a card put on a link in a frame (T685)", () => {
  for (const hand of [false, true])
    test(`both ends in one frame: the new card is in it too, drawn inside it${hand ? ", by hand" : ""}`, () => {
      const t = table(`${SHOP}\n${hand ? "placing hand\n" : ""}add container "Cache" --between CT1 CT2`);
      expect(parentOf(t, "Cache")).toBe("Y1");
      const scene = layoutBoard(t.board());
      const [frame, card] = ["Y1", "CT3"].map((id) => scene.cards.find((c) => c.id === id));
      if (!frame || !card) throw new Error("not drawn");
      expect(card.x >= frame.x && card.x + card.w <= frame.x + frame.w).toBe(true);
      expect(card.y >= frame.y && card.y + card.h <= frame.y + frame.h).toBe(true);
    });

  test("one gesture: one undo takes the card, its links and its frame back", () => {
    const t = table(SHOP);
    const edges = JSON.stringify(t.board().edges);
    t.do(putOn("Cache", "CT1", "CT2"));
    t.do({ kind: "undo", board: "boutique" });
    expect(t.board().elements.some((e) => e.label === "Cache")).toBe(false);
    expect(JSON.stringify(t.board().edges)).toBe(edges);
  });

  test("ends in two frames: in none, and the answer says where each end is", () => {
    const t = table(TWO);
    expect(betweenFrames(t.ws, putOn("File", "CT2", "CT3"))).toEqual([
      'the new card "File" is in no frame: CT2 is in Y1, CT3 in Y2; attach it to one if it belongs there',
    ]);
    t.do(putOn("File", "CT2", "CT3"));
    expect(parentOf(t, "File")).toBeUndefined();
  });

  test("one end in a frame, the other in none: in none, said too; both in none or in one: nothing said", () => {
    const t = table(TWO);
    expect(betweenFrames(t.ws, putOn("Porte", "P1", "CT1"))).toEqual([
      'the new card "Porte" is in no frame: P1 is in none, CT1 in Y1; attach it to one if it belongs there',
    ]);
    expect(betweenFrames(t.ws, putOn("Cache", "CT1", "CT2"))).toEqual([]);
    expect(betweenFrames(table(SHOP.replace(/attach.*\n?/g, "")).ws, putOn("Cache", "CT1", "CT2"))).toEqual(
      [],
    );
  });

  test("the hub answers it as a warning, the card added all the same", () => {
    const hub = new Hub(memoryJournal(), () => new Date(T0));
    hub.dispatch(parseBatch(TWO, undefined).map(parseCommand), { actor: "agent" });
    const { warnings } = hub.dispatch([putOn("File", "CT2", "CT3")], { actor: "agent" });
    expect(warnings).toContain(
      'the new card "File" is in no frame: CT2 is in Y1, CT3 in Y2; attach it to one if it belongs there',
    );
    expect(hub.workspace.boards[0]?.elements.some((e) => e.label === "File")).toBe(true);
  });

  test("a frame that cannot hold the new card's kind: in none, and said", () => {
    const t = table(SHOP);
    const person = parseCommand({
      kind: "add",
      board: "boutique",
      type: "person",
      label: "Admin",
      between: { src: "CT1", dst: "CT2" },
    });
    expect(betweenFrames(t.ws, person)).toEqual(['the new card "Admin" is in no frame: Y1 holds no person']);
    t.do(person);
    expect(parentOf(t, "Admin")).toBeUndefined();
  });

  test("an end framed or unframed earlier in the same batch: the answer says what was done", () => {
    const loose = SHOP.replace("attach CT2 Y1", "");
    const hub = new Hub(memoryJournal(), () => new Date(T0));
    hub.dispatch(parseBatch(loose, undefined).map(parseCommand), { actor: "agent" });
    const framed = hub.dispatch(
      [
        parseCommand({ kind: "attach", board: "boutique", id: "CT2", parent: "Y1" }),
        putOn("N", "CT1", "CT2"),
      ],
      { actor: "agent" },
    );
    expect(hub.workspace.boards[0]?.elements.find((e) => e.label === "N")?.parent).toBe("Y1");
    expect(framed.warnings.filter((w) => w.includes("no frame"))).toEqual([]);
    const unframed = hub.dispatch(
      // The link CT1 → CT2 runs through N now: M goes on N → CT2.
      [parseCommand({ kind: "detach", board: "boutique", id: "CT2" }), putOn("M", "CT3", "CT2")],
      { actor: "agent" },
    );
    expect(unframed.warnings).toContain(
      'the new card "M" is in no frame: CT3 is in Y1, CT2 in none; attach it to one if it belongs there',
    );
  });
});
