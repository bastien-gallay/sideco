import { describe, expect, test } from "bun:test";
import { opensMark, opensSaid, originSaid } from "../../src/web/origin-words.ts";

describe("the words of a board's card (S13)", () => {
  test("a board's head says the card it details, by its name, and where it is", () => {
    const o = { card: "Y2", board: "c4-system", label: "Sideco" };
    expect(originSaid(o, "fr")).toEqual({
      text: "↑ Sideco",
      title: "Ce tableau détaille Y2 « Sideco », sur c4-system : l'ouvrir",
    });
    expect(originSaid(o, "en").text).toBe("↑ Sideco");
  });

  test("a card removed is said removed, by its id, with nothing to open", () => {
    expect(originSaid({ card: "Y2" }, "fr").text).toBe("↑ Y2, retirée");
    expect(originSaid({ card: "Y2" }, "en").title).toBe("This board details Y2, removed from its board");
  });

  test("a card's panel and its mark name the board it opens; the mark links to it", () => {
    expect(opensSaid("Conteneurs", "fr")).toBe("Détaillée dans « Conteneurs »");
    const mark = opensMark({ w: 200, h: 100 }, { id: "conteneurs", title: "Les <conteneurs>" }, "en");
    expect(mark).toContain('href="#/b/conteneurs"');
    expect(mark).toContain("Opens the board “Les &lt;conteneurs&gt;”");
    expect(mark).toContain("↘");
  });
});
