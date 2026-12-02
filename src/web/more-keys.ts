/**
 * Keys the sheet tells that messages.ts does not hold (S332, S334): messages.ts is
 * at its ceiling, so a new key says its words here, and where it goes on the sheet.
 */
import type { Locale } from "../domain/i18n.ts";

/** Each key with the key it follows on the sheet. */
interface More {
  /** The key this one follows; with `starts`, the key that starts by it: Alt and its arrows differ by board. */
  after: string;
  starts?: true;
  row: [string, string];
  /** What the row says on a kanban, in its word, and on a diagram, where the key does not do quite the same. */
  kanban?: [string, string];
  graph?: [string, string];
  columns?: true;
  cells?: true;
}

const MORE: Record<Locale, More[]> = {
  en: [
    {
      after: "← → ↑ ↓",
      columns: true,
      row: ["PgUp, PgDn, Home, End", "Along the column: a page further, its first card, its last"],
    },
    { after: "← → ↑ ↓", columns: true, row: ["G, then 1 to 9", "To that column: its first card"] },
    // Where it lands is the board's to say: under the card, in the lane of its kind, at the next rank of a diagram.
    {
      after: "Alt +",
      starts: true,
      row: ["A", "Add a card linked from this one"],
      graph: ["A", "The same: the next step, linked"],
    },
    { after: "E", row: ["I", "Read its detail, in the right panel"] },
    {
      after: "/ or ⌘K / Ctrl+K",
      row: ["B then B, S", "To the boards; to Claude's sessions"],
    },
    {
      after: "Shift + ← → ↑ ↓",
      cells: true,
      row: ["Shift + Home, End", "Send the card to the top of its cell, or to its foot"],
      kanban: ["Shift + Home, End", "Send the card to the top of its column, or to its foot"],
    },
    { after: "E", row: ["T", "Add a label, in the right panel"] },
    { after: "E", row: ["C", "On a label of the right panel: the colour of its key"] },
    { after: "L", row: ["O", "Follow its links, O again the next; Shift + O, back to it"] },
    { after: "N", row: ["R", "Answer its note, in the right panel; Shift + R resolves it"] },
    { after: "Space", row: ["X", "Keep it chosen, and choose more"] },
    { after: "Space", row: ["M", "With several chosen: the menu that moves them to a column"] },
    {
      columns: true,
      after: "Space",
      row: ["Shift + Space", "Choose every card from the one chosen to this one"],
    },
    {
      columns: true,
      after: "Space",
      row: [
        "⌘A / Ctrl+A, or C then A",
        "Choose every card of the column; ⌘A again, the board but folded or faded cards",
      ],
    },
    { columns: true, after: "Space", row: ["C then Z", "Fold the column, or open it"] },
    { after: "Space", row: ["F", "Put the card chosen in the focus, or take it out; several, all of them"] },
    { after: "< and >, or [ and ]", row: ["B then D", "Remove the board, once asked"] },
    {
      after: "< and >, or [ and ]",
      row: ["B then Z", "Zen: the board alone, the rest steps aside; again, it comes back"],
    },
    {
      after: "< and >, or [ and ]",
      row: ["P then D, N, A, H, S", "A tab on the right: Detail, Notes, Notifications, History, Session"],
    },
  ],
  fr: [
    {
      after: "← → ↑ ↓",
      columns: true,
      row: [
        "Pg préc., Pg suiv., Début, Fin",
        "Le long de la colonne : une page plus loin, sa première carte, sa dernière",
      ],
    },
    { after: "← → ↑ ↓", columns: true, row: ["G, puis 1 à 9", "À cette colonne : sa première carte"] },
    {
      after: "Alt +",
      starts: true,
      row: ["A", "Ajouter une carte liée à celle-ci"],
      graph: ["A", "De même : l'étape suivante, liée"],
    },
    { after: "E", row: ["I", "Lire son détail, dans le panneau de droite"] },
    {
      after: "/ ou ⌘K / Ctrl+K",
      row: ["B puis B, S", "Aux tableaux ; aux sessions de Claude"],
    },
    {
      after: "Maj + ← → ↑ ↓",
      cells: true,
      row: ["Maj + Début, Fin", "Envoyer la carte en haut de sa case, ou en bas"],
      kanban: ["Maj + Début, Fin", "Envoyer la carte en haut de sa colonne, ou en bas"],
    },
    { after: "E", row: ["T", "Ajouter un label, dans le panneau de droite"] },
    { after: "E", row: ["C", "Sur un label du panneau de droite : la couleur de sa clé"] },
    { after: "L", row: ["O", "Suivre ses liens, O encore le suivant ; Maj + O, y revenir"] },
    { after: "N", row: ["R", "Répondre à sa note, à droite ; Maj + R la résout"] },
    {
      after: "Espace",
      row: ["X", "La garder choisie, en choisir d'autres"],
    },
    { after: "Espace", row: ["M", "À plusieurs : le menu qui les envoie vers une colonne"] },
    {
      columns: true,
      after: "Espace",
      row: ["Maj + Espace", "Choisir toutes les cartes de celle choisie à celle-ci"],
    },
    {
      columns: true,
      after: "Espace",
      row: [
        "⌘A / Ctrl+A, ou C puis A",
        "Choisir toute la colonne ; ⌘A encore, le tableau sauf repliées ou estompées",
      ],
    },
    { columns: true, after: "Espace", row: ["C puis Z", "Replier la colonne, ou l'ouvrir"] },
    { after: "Espace", row: ["F", "Mettre la carte choisie au focus, ou l'en sortir ; plusieurs, toutes"] },
    { after: "< et >, ou [ et ]", row: ["B puis D", "Supprimer le tableau, après confirmation"] },
    {
      after: "< et >, ou [ et ]",
      row: ["B puis Z", "Zen : le tableau seul, le reste s'efface ; de nouveau, il revient"],
    },
    {
      after: "< et >, ou [ et ]",
      row: ["P puis D, N, A, H, S", "Un onglet à droite : Détail, Notes, Notifications, Historique, Session"],
    },
  ],
};

/**
 * The rows of the sheet with the keys told here, each after the key it follows; left out where that key is not
 * told. A key of the columns is told where the lanes are columns: a kanban, a retro; a key of the cells where
 * the board has cells, which a diagram has not.
 */
export function withMoreKeys(
  rows: readonly [string, string][],
  locale: Locale,
  columns = false,
  cells = true,
): [string, string][] {
  const told = MORE[locale].filter((more) => (columns || !more.columns) && (cells || !more.cells));
  const follows = (more: More, key: string) =>
    more.starts ? key.startsWith(more.after) : more.after === key;
  const says = (more: More) => (columns && more.kanban) || (!cells && more.graph) || more.row;
  return rows.flatMap((row) => [row, ...told.filter((more) => follows(more, row[0])).map(says)]);
}
