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
  /** A key of a story map's activities and lanes (T400). */
  storyMap?: true;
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
      graph: ["A", "The same: the next card, linked"],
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
    { after: "E", row: ["V", "Read it in a sheet beside it, with its notes"] },
    { after: "L", row: ["O, U", "Links: O, again the next, Shift + O back; U, its story"] },
    { after: "N", row: ["R", "Answer its note, in the right panel; Shift + R resolves it"] },
    { after: "Space", row: ["X", "Keep it chosen, and choose more"] },
    {
      columns: true,
      after: "Space",
      row: ["Space or a click again", "On a story: its tasks too; once more, the story alone"],
    },
    { after: "Space", row: ["M", "With several chosen: move them to a column"] },
    {
      columns: true,
      after: "Space",
      row: ["Shift + Space", "Choose every card from the one chosen to this one"],
    },
    {
      columns: true,
      after: "Space",
      row: ["⌘A / Ctrl+A, or C then A", "Choose the column; again, all but folded or faded cards"],
    },
    { columns: true, after: "Space", row: ["C then Z", "Fold the column, or open it"] },
    // The column's keys are the activity's; the lane's, side by side with them (T400).
    {
      storyMap: true,
      after: "Space",
      row: ["C then Z, C then A", "Fold the card's activity, or open it; choose the activity's stories"],
    },
    {
      storyMap: true,
      after: "Space",
      row: ["H then Z, H then A", "Fold the story's lane, or open it; choose the lane's stories"],
    },
    { after: "Space", row: ["F", "Put it in the focus or take it out; several, all"] },
    { after: "< and >, or [ and ]", row: ["B then N", "A new board: its title, its workshop"] },
    { after: "< and >, or [ and ]", row: ["B then D", "Remove the board, once asked"] },
    {
      after: "< and >, or [ and ]",
      row: ["B then Z", "Zen: the board alone; again, the rest comes back"],
    },
    {
      after: "< and >, or [ and ]",
      row: ["P then D, N, H, S", "A tab on the right: Detail, Notes, History, Session"],
    },
    {
      after: "< and >, or [ and ]",
      row: ["P then L", "The right panel wide, or back to its width"],
    },
  ],
  fr: [
    {
      after: "← → ↑ ↓",
      columns: true,
      row: ["Pg préc., Pg suiv., Début, Fin", "Dans la colonne : une page plus loin, le début, la fin"],
    },
    { after: "← → ↑ ↓", columns: true, row: ["G, puis 1 à 9", "À cette colonne : sa première carte"] },
    {
      after: "Alt +",
      starts: true,
      row: ["A", "Ajouter une carte liée à celle-ci"],
      graph: ["A", "De même : la carte suivante, liée"],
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
    { after: "E", row: ["T", "Ajouter une étiquette, dans le panneau de droite"] },
    { after: "E", row: ["C", "Sur une étiquette à droite : la couleur de sa clé"] },
    { after: "E", row: ["V", "La lire dans une feuille à côté, avec ses notes"] },
    { after: "L", row: ["O, U", "Liens : O, encore le suivant, Maj + O retour ; U, sa story"] },
    { after: "N", row: ["R", "Répondre à sa note, à droite ; Maj + R la résout"] },
    {
      after: "Espace",
      row: ["X", "La garder choisie, en choisir d'autres"],
    },
    {
      columns: true,
      after: "Espace",
      row: ["Espace ou un clic de plus", "Sur une story : ses tâches aussi ; encore, la story seule"],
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
      row: ["⌘A / Ctrl+A, ou C puis A", "Choisir la colonne ; encore, tout sauf replié ou estompé"],
    },
    { columns: true, after: "Espace", row: ["C puis Z", "Replier la colonne, ou l'ouvrir"] },
    {
      storyMap: true,
      after: "Espace",
      row: [
        "C puis Z, C puis A",
        "Replier l'activité de la carte, ou l'ouvrir ; choisir les stories de l'activité",
      ],
    },
    {
      storyMap: true,
      after: "Espace",
      row: [
        "H puis Z, H puis A",
        "Replier le couloir de la story, ou l'ouvrir ; choisir les stories du couloir",
      ],
    },
    { after: "Espace", row: ["F", "La mettre au focus ou l'en sortir ; à plusieurs, toutes"] },
    { after: "< et >, ou [ et ]", row: ["B puis N", "Un nouveau tableau : son titre, son atelier"] },
    { after: "< et >, ou [ et ]", row: ["B puis D", "Supprimer le tableau, après confirmation"] },
    {
      after: "< et >, ou [ et ]",
      row: ["B puis Z", "Zen : le tableau seul ; de nouveau, le reste revient"],
    },
    {
      after: "< et >, ou [ et ]",
      row: ["P puis D, N, H, S", "Un onglet à droite : Détail, Notes, Historique, Session"],
    },
    {
      after: "< et >, ou [ et ]",
      row: ["P puis L", "Le panneau de droite large, ou à sa largeur"],
    },
  ],
};

/**
 * The rows of the sheet with the keys told here, each after the key it follows; left out where that key is not
 * told. A key of the columns is told where the lanes are columns: a kanban, a retro; a key of the cells where
 * the board has cells, which a diagram has not; a key of a story map on a story map.
 */
export function withMoreKeys(
  rows: readonly [string, string][],
  locale: Locale,
  columns = false,
  cells = true,
  storyMap = false,
): [string, string][] {
  const told = MORE[locale].filter(
    (more) => (columns || !more.columns) && (cells || !more.cells) && (storyMap || !more.storyMap),
  );
  const follows = (more: More, key: string) =>
    more.starts ? key.startsWith(more.after) : more.after === key;
  const says = (more: More) => (columns && more.kanban) || (!cells && more.graph) || more.row;
  return rows.flatMap((row) => [row, ...told.filter((more) => follows(more, row[0])).map(says)]);
}
