/**
 * The "+" between two cards (S53, S529, T700, D86): over the gap between two cards of a stack, one "+" adds a
 * card of the kind of the card above, before the card below; never in a folded group, never on a diagram.
 */
import { describe, expect, test } from "bun:test";
import { type Card, layoutBoard, locate } from "../../src/domain/layout/index.ts";
import { placeOn } from "../../src/web/add-place.ts";
import { gapOffer } from "../../src/web/gap-offer.ts";
import { GAP_HELP, withGapHelp } from "../../src/web/gap-words.ts";
import { MESSAGES } from "../../src/web/messages.ts";
import { FLOW, LANED_MAP, table } from "../support.ts";

const SPRINT = `board new "Sprint" --format kanban --id sprint
add story "Payer en ligne" --lane todo
add task "Relire le contrat" --lane todo
add blocker "Port bloqué" --lane todo
add task "Publier" --lane todo`;

/** The gap between two cards: the middle of it, under the card above. */
const between = (above: Card, below: Card) => ({
  x: below.x + below.w / 2,
  y: (above.y + above.h + below.y) / 2,
});

function offerBetween(script: string, a: string, b: string, nudge = 0) {
  const board = table(script).board();
  const scene = layoutBoard(board);
  const card = (id: string) => scene.cards.find((c) => c.id === id) as Card;
  const at = between(card(a), card(b));
  const target = locate(board, at.x, at.y + nudge);
  return { offer: gapOffer(board, scene, target, { x: at.x, y: at.y + nudge }), target, at, scene, card };
}

describe("a + between two cards (T700)", () => {
  test("in a kanban: the kind of the card above, before the card below, in the gap", () => {
    const { offer, card } = offerBetween(SPRINT, "T1", "B1");
    expect(offer).toMatchObject({ type: "task", before: "B1", gap: true });
    const [t1, b1] = [card("T1"), card("B1")];
    // Its middle is the gap's: it sits across the two cards' edges, no wider than a card.
    expect((offer?.y ?? 0) + (offer?.h ?? 0) / 2).toBeCloseTo((t1.y + t1.h + b1.y) / 2, 0);
    expect(offer?.w).toBeLessThan(b1.w);
  });

  test("the kind follows the card above: a blocker over a task offers a blocker", () => {
    expect(offerBetween(SPRINT, "B1", "T2").offer).toMatchObject({ type: "blocker", before: "T2" });
  });

  test("lands where a double click there lands: the same place, before the same card", () => {
    const { offer, target } = offerBetween(SPRINT, "T1", "B1");
    expect(placeOn(target, "task")).toMatchObject({ lane: "todo", before: offer?.before });
  });

  test("in a story map's cell: a story before the story below", () => {
    const map = `board new "Parcours" --format story-map --id parcours
add activity "Acheter" --col 1
add step "Choisir" --col 1
add story "Voir le catalogue" --col 1
add story "Filtrer" --col 1`;
    const { offer, target } = offerBetween(map, "S1", "S2");
    expect(offer).toMatchObject({ type: "story", before: "S2" });
    expect(placeOn(target, undefined)).toMatchObject({ before: "S2" });
  });

  test("not between two rows of a timeline: a step over the first story of its cell", () => {
    const map = `board new "Parcours" --format story-map --id parcours
add activity "Acheter" --col 1
add step "Choisir" --col 1
add story "Voir le catalogue" --col 1`;
    expect(offerBetween(map, "J1", "S1").offer).toBeUndefined();
  });

  test("not between two versions of a story map: two cells, not one stack", () => {
    expect(offerBetween(LANED_MAP, "S1", "S2").offer).toBeUndefined();
  });

  test("not on the cards themselves: only in the gap and a few pixels about it", () => {
    expect(offerBetween(SPRINT, "T1", "B1", 20).offer).toBeUndefined();
    expect(offerBetween(SPRINT, "T1", "B1", -20).offer).toBeUndefined();
  });

  test("not in a folded group: between a story and its task, nor between its tasks", () => {
    const folded = `board new "Sprint" --format kanban --id sprint
add story "Payer en ligne" --lane todo
add task "Brancher la banque" --from S1 --lane todo
add task "Écran de paiement" --from S1 --lane todo
add task "Seule" --lane todo
view folded`;
    expect(offerBetween(folded, "S1", "T1").offer).toBeUndefined();
    expect(offerBetween(folded, "T1", "T2").offer).toBeUndefined();
    // After the group, before a card of its own: offered.
    expect(offerBetween(folded, "T2", "T3").offer).toMatchObject({ before: "T3" });
  });

  test("not on a diagram: a flow's cards have no stack", () => {
    const board = table(FLOW).board();
    const scene = layoutBoard(board);
    const [a] = scene.cards;
    const at = { x: (a?.x ?? 0) + 10, y: (a?.y ?? 0) + (a?.h ?? 0) + 4 };
    expect(gapOffer(board, scene, locate(board, at.x, at.y), at)).toBeUndefined();
  });
});

describe("the sheet of keys and gestures says it (T700)", () => {
  test("on a board of stacks, after dragging a card, in both languages, with Alt + ↓; not on a diagram nor a grid", () => {
    for (const locale of ["en", "fr"] as const) {
      const said = (how: "kanban" | "timeline" | "lanes" | "graph" | "grid") =>
        withGapHelp(MESSAGES[locale].mouseList(how), how, locale);
      for (const how of ["timeline", "lanes"] as const) {
        expect(said(how)[1]).toEqual(GAP_HELP[locale]);
        expect(said(how)[1]?.[1]).toContain("Alt + ↓");
      }
      // A kanban's sheet is full at 1440 by 900: its "+" between two headings says it, no line more.
      expect(said("kanban")).toEqual(MESSAGES[locale].mouseList("kanban"));
      expect(said("kanban").find(([g]) => /two cards|deux cartes/.test(g))?.[1]).toContain("Alt + ↓");
      for (const how of ["graph", "grid"] as const)
        expect(said(how)).toEqual(MESSAGES[locale].mouseList(how));
    }
  });
});
