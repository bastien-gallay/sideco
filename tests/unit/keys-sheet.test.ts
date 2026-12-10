/**
 * The sheet of keys says what the board in view takes: a plan's own axes by
 * their names, and the double-clicks that rewrite a lane's subtitle or an axis.
 */
import { describe, expect, test } from "bun:test";
import { MESSAGES } from "../../src/web/messages.ts";
import { withMoreKeys } from "../../src/web/more-keys.ts";

const says = (rows: [string, string][]) => rows.map(([keys, does]) => `${keys} = ${does}`).join("\n");

describe("the sheet of keys", () => {
  test("names a plan's axes as the board does", () => {
    expect(says(MESSAGES.en.shortcutList("grid", false, { y: "Origin", x: "Effect" }))).toContain(
      "↑ ↓ Origin, ← → Effect",
    );
    expect(says(MESSAGES.fr.shortcutList("grid", false, { y: "Origine", x: "Effet" }))).toContain(
      "↑ ↓ Origine, ← → Effet",
    );
  });

  test("tells T, which adds a label, after E (S332)", () => {
    const en = withMoreKeys(MESSAGES.en.shortcutList("kanban", true), "en").map(([keys]) => keys);
    expect(en[en.indexOf("E") + 2]).toBe("T");
    expect(says(withMoreKeys(MESSAGES.fr.shortcutList("kanban", true), "fr"))).toContain(
      "T = Ajouter une étiquette, dans le panneau de droite",
    );
  });

  test("tells the keys that go along a column where the lanes are columns, after the arrows (T284)", () => {
    const rows = MESSAGES.en.shortcutList("kanban", true);
    const en = withMoreKeys(rows, "en", true).map(([keys]) => keys);
    expect(en[en.indexOf("← → ↑ ↓") + 1]).toBe("PgUp, PgDn, Home, End");
    expect(withMoreKeys(rows, "en").map(([keys]) => keys)).not.toContain("PgUp, PgDn, Home, End");
    expect(says(withMoreKeys(MESSAGES.fr.shortcutList("kanban", true), "fr", true))).toContain(
      "Pg préc., Pg suiv., Début, Fin = Dans la colonne",
    );
  });

  test("tells B then F only on a board whose stories fold their tasks, not on a retro's columns (T589)", () => {
    const keys = (folds: boolean) =>
      withMoreKeys(MESSAGES.en.shortcutList("kanban", true), "en", true, true, false, folds).map(([k]) => k);
    expect(keys(true)).toContain("B then Z, F");
    expect(keys(false)).not.toContain("B then Z, F");
    expect(keys(false)).toContain("B then Z");
  });

  test("tells I, which reads the detail, after E which writes it (T276)", () => {
    const en = withMoreKeys(MESSAGES.en.shortcutList("kanban", true), "en").map(([keys]) => keys);
    expect(en[en.indexOf("E") + 1]).toBe("I");
    expect(says(withMoreKeys(MESSAGES.fr.shortcutList("graph", true), "fr"))).toContain(
      "I = Lire son détail, dans le panneau de droite",
    );
  });

  test("tells A, which adds a linked card, after Alt and the arrows which add one too (T272, T304)", () => {
    const en = withMoreKeys(MESSAGES.en.shortcutList("kanban", true), "en").map(([keys]) => keys);
    expect(en[en.indexOf("Alt + ← → ↑ ↓") + 1]).toBe("A");
    expect(says(withMoreKeys(MESSAGES.fr.shortcutList("kanban", true), "fr"))).toContain(
      "A = Ajouter une carte liée à celle-ci",
    );
    // On a diagram Alt and an arrow say it already: A is the same. Where the card lands is not the sheet's to
    // say: a story's task goes to the first lane, not under the story.
    const flow = says(withMoreKeys(MESSAGES.en.shortcutList("graph", true), "en", false, false));
    expect(flow).toContain("A = The same: the next card, linked");
    expect(says(withMoreKeys(MESSAGES.en.shortcutList("kanban", true), "en", true))).not.toContain(
      "under it",
    );
  });

  test("says a row in the word of the board, and in one line (T304)", () => {
    // A kanban has lanes: the key that sends a card to an end says lane, as Shift and the arrows do.
    const kanban = says(withMoreKeys(MESSAGES.en.shortcutList("kanban", true), "en", true));
    expect(kanban).toContain("Shift + Home, End = Send the card to the top of its column, or to its foot");
    expect(says(withMoreKeys(MESSAGES.fr.shortcutList("kanban", true), "fr", true))).toContain(
      "Maj + Début, Fin = Envoyer la carte en haut de sa colonne, ou en bas",
    );
    // X stands by Space, which chooses too.
    const keys = withMoreKeys(MESSAGES.en.shortcutList("kanban", true), "en").map(([key]) => key);
    expect(keys[keys.indexOf("Space") + 1]).toBe("X");
    // Each row says what it does in one line of the wide sheet, which holds 58 letters at 1440 px (T319): the
    // guide tells the rest. A gesture of the mouse, in the narrower column of keys, takes two lines at most.
    for (const locale of ["en", "fr"] as const)
      for (const how of ["timeline", "lanes", "kanban", "grid", "graph"] as const) {
        for (const [, does] of withMoreKeys(
          MESSAGES[locale].shortcutList(how, true),
          locale,
          how === "kanban",
          how !== "graph",
        ))
          expect(does.length, does).toBeLessThanOrEqual(58);
        for (const [gesture, does] of MESSAGES[locale].mouseList(how)) {
          expect(does.length, does).toBeLessThanOrEqual(58);
          expect(gesture.length, gesture).toBeLessThanOrEqual(60);
        }
      }
  });

  test("tells Shift and Home or End, which send a card to an end of its cell, after Shift and the arrows (S355)", () => {
    const en = withMoreKeys(MESSAGES.en.shortcutList("kanban", true), "en").map(([keys]) => keys);
    expect(en[en.indexOf("Shift + ← → ↑ ↓") + 1]).toBe("Shift + Home, End");
    expect(says(withMoreKeys(MESSAGES.fr.shortcutList("kanban", true), "fr"))).toContain(
      "Maj + Début, Fin = Envoyer la carte en haut de sa case, ou en bas",
    );
    // A diagram has no cell: its sheet does not tell a key that does nothing there.
    expect(says(withMoreKeys(MESSAGES.en.shortcutList("graph", true), "en", false, false))).not.toContain(
      "Home, End",
    );
  });

  test("tells B then B, and S, which reach the lists of boards and of sessions, after the search (T275, T273, T353)", () => {
    const en = withMoreKeys(MESSAGES.en.shortcutList("kanban", true), "en").map(([keys]) => keys);
    expect(en[en.indexOf("/ or ⌘K / Ctrl+K") + 1]).toBe("B then B, S");
    expect(says(withMoreKeys(MESSAGES.fr.shortcutList("graph", true), "fr"))).toContain(
      "B puis B, S = Aux tableaux ; aux sessions de Claude",
    );
  });

  test("tells Redo beside Undo, with every key that does it", () => {
    expect(says(MESSAGES.en.shortcutList("kanban", true))).toContain(
      "⇧⌘Z / Ctrl+Shift+Z or Ctrl+Y = Redo the change undone",
    );
    expect(says(MESSAGES.fr.shortcutList("kanban", true))).toContain(
      "⇧⌘Z / Ctrl+Maj+Z ou Ctrl+Y = Rétablir le changement annulé",
    );
  });

  test("tells the double-clicks on a subtitle, and on an axis or its ends", () => {
    const kanban = says(MESSAGES.en.mouseList("kanban"));
    expect(kanban).toContain("Double-click a subtitle, or Add a subtitle");
    expect(kanban).not.toContain("axis");
    const grid = says(MESSAGES.en.mouseList("grid"));
    expect(grid).toContain("Double-click an axis, or a word at one of its ends");
    expect(says(MESSAGES.fr.mouseList("grid"))).toContain(
      "Double-clic sur un axe, ou un mot à l'un de ses bouts",
    );
    expect(says(MESSAGES.en.mouseList("graph"))).not.toContain("subtitle");
  });
});

describe("the zen mode on the sheet", () => {
  test("tells B then N, B then D and B then Z after the keys that fold the panels: a new board, the board removed, alone, and back (T353, T423)", () => {
    const en = withMoreKeys(MESSAGES.en.shortcutList("kanban", true), "en");
    const keys = en.map(([key]) => key);
    expect(keys.slice(keys.indexOf("< and >, or [ and ]") + 1).slice(0, 3)).toEqual([
      "B then N",
      "B then D",
      "B then Z",
    ]);
    expect(says(en)).toContain("B then Z = Zen: the board alone; again, the rest comes back");
    expect(says(withMoreKeys(MESSAGES.fr.shortcutList("graph", false), "fr"))).toContain(
      "B puis Z = Zen : le tableau seul ; de nouveau, le reste revient",
    );
  });
});

describe("the tabs of the right panel on the sheet (T338)", () => {
  test("tells P then a letter after B then Z, each tab by its name (T353)", () => {
    const en = withMoreKeys(MESSAGES.en.shortcutList("kanban", true), "en");
    const keys = en.map(([key]) => key);
    expect(keys[keys.indexOf("B then Z") + 1]).toBe("P then D, N, H, S");
    expect(says(en)).toContain("P then D, N, H, S = A tab on the right: Detail, Notes, History, Session");
    expect(says(withMoreKeys(MESSAGES.fr.shortcutList("graph", false), "fr"))).toContain(
      "P puis D, N, H, S = Un onglet à droite : Détail, Notes, Historique, Session",
    );
  });
});
