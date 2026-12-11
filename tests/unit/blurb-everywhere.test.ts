/**
 * The detail under a card's name in every workshop (S128, S528, T696, D83): two lines of it, one on a kanban,
 * its first paragraph flat, cut with …; and the layouts make room for it, so that no card stands on another.
 */
import { describe, expect, test } from "bun:test";
import { type Card, layoutBoard } from "../../src/domain/layout/index.ts";
import { plainDetail } from "../../src/domain/layout/scene.ts";
import { FLOW, IMPACT_EFFORT, KANBAN, LANED_MAP, ORDERING, table } from "../support.ts";

const LONG =
  "Une phrase assez longue pour remplir bien plus que deux lignes d'une carte, et même trois ou quatre.";

/** The cards of a board laid out, after the script and a detail on each id given. */
function laid(script: string, ids: readonly string[], detail = LONG): Card[] {
  const t = table(script);
  for (const id of ids) t.do({ kind: "annotate", board: t.board().id, id, detail });
  return layoutBoard(t.board()).cards;
}

const card = (cards: Card[], id: string): Card => {
  const found = cards.find((c) => c.id === id);
  if (!found) throw new Error(`no card ${id}`);
  return found;
};

/** No two cards of the scene overlap. */
function apart(cards: Card[]): void {
  for (const a of cards)
    for (const b of cards) {
      if (a === b || a.frame || b.frame) continue;
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      expect({ a: a.id, b: b.id, overlap }).toEqual({ a: a.id, b: b.id, overlap: false });
    }
}

describe("the detail under a card's name (T696)", () => {
  const cases = [
    ["flow", FLOW, "F1", 1],
    ["event-storming", ORDERING, "Commande passée", 2],
    ["story-map", LANED_MAP, "Voir le catalogue", 2],
    ["impact-effort", IMPACT_EFFORT, "I1", 2],
    ["kanban", KANBAN, "T2", 1],
  ] as const;

  for (const [workshop, script, given, lines] of cases)
    test(`${workshop}: ${lines} line${lines > 1 ? "s" : ""} of it, the last cut with …`, () => {
      const t = table(script);
      const id = t.board().elements.find((e) => e.id === given || e.label === given)?.id ?? given;
      const cards = laid(script, [id]);
      const blurb = card(cards, id).blurb ?? [];
      expect(blurb).toHaveLength(lines);
      expect(blurb.at(-1)?.endsWith("…")).toBe(true);
    });

  test("a retro shows it too", () => {
    const retro = `board new "Rétro" --format retro --id retro\nadd point "Les revues traînent" --lane drop`;
    const id = table(retro).board().elements[0]?.id ?? "";
    expect(card(laid(retro, [id]), id).blurb).toHaveLength(2);
  });

  test("a card with no detail is as it was", () => {
    expect(card(laid(KANBAN, []), "T2").blurb).toBeUndefined();
  });

  test("a detail that opens on a heading or a list reads as words, without its marks", () => {
    const blurbOf = plainDetail;
    // A heading over its paragraph, as a detail written in markdown has it: the heading, then the words.
    expect(blurbOf("## Intention\n\nPayer avant de servir")).toBe("Intention — Payer avant de servir");
    expect(blurbOf("## Intention\nPayer avant de servir")).toBe("Intention — Payer avant de servir");
    expect(blurbOf("# Paiement\n## Intention\n\nPayer")).toBe("Paiement — Intention — Payer");
    expect(blurbOf("## Intention")).toBe("Intention");
    expect(blurbOf("- carte\n- espèces")).toBe("carte · espèces");
    expect(blurbOf("1. choisir\n2. payer")).toBe("choisir · payer");
    expect(blurbOf("Moyens :\n- carte\n- espèces")).toBe("carte · espèces");
  });
});

describe("a rubric that opens the detail is left out (T696, O2)", () => {
  const blurbOf = (detail: string) => card(laid(KANBAN, ["T2"], detail), "T2").blurb?.join(" ");

  test("one word and a colon, as our cards open: the words after it show", () => {
    expect(blurbOf("Intention : voir le jeu")).toBe("voir le jeu");
    expect(blurbOf("**Intention** : voir le jeu")).toBe("voir le jeu");
    expect(blurbOf("Idée: un menu")).toBe("un menu");
  });

  test("not a sentence with a colon further on, nor a rubric with nothing after it", () => {
    expect(blurbOf("Payer en ligne : carte")).toBe("Payer en ligne : carte");
    expect(blurbOf("Intention :")).toBe("Intention :");
    expect(blurbOf("12:30 la revue")).toBe("12:30 la revue");
  });
});

describe("the layouts make room for it (T696)", () => {
  test("a kanban: the cards of a lane, each with its line, stand apart", () => {
    apart(laid(KANBAN, ["T2", "B1", "T3", "T4"]));
  });

  test("an event storming: the stack of a column stands apart", () => {
    apart(
      laid(
        ORDERING,
        table(ORDERING)
          .board()
          .elements.map((e) => e.id),
      ),
    );
  });

  test("a story map: the stories of a cell stand apart", () => {
    const t = table(LANED_MAP);
    const ids = t.board().elements.map((e) => e.id);
    apart(laid(LANED_MAP, ids));
  });

  test("a kanban viewed folded: a task under its story shows no detail, the story does", () => {
    const sprint = `board new "Sprint" --format kanban --id sprint
add story "Payer en ligne"
add task "Brancher la banque" --from S1
add task "Écran de paiement" --from S1
view folded`;
    const cards = laid(sprint, ["S1", "T1", "T2"]);
    expect(card(cards, "S1").blurb).toHaveLength(1);
    expect(card(cards, "T1").blurb).toBeUndefined();
    apart(cards);
  });
});
