/**
 * What the Archive… gesture says (T443), in each language: apart from archive-ask.ts, which needs the page,
 * so that a test reads them, and apart from messages.ts, which is at its ceiling.
 */
import type { Locale } from "../domain/i18n.ts";

interface Words {
  button: string;
  title: string;
  to: string;
  leaving: (count: number) => string;
  staying: (count: number) => string;
  heldBy: (open: string) => string;
  itsStory: (story: string) => string;
  none: string;
  noBoard: string;
  archive: (count: number) => string;
  cancel: string;
}

export const WORDS: Record<Locale, Words> = {
  en: {
    button: "Archive the done cards…",
    title: "Archive the done cards",
    to: "To the board",
    leaving: (count) => (count === 1 ? "1 card goes" : `${count} cards go`),
    staying: (count) =>
      count === 1 ? "1 stays, held by an open card" : `${count} stay, held by an open card`,
    heldBy: (open) => `held by ${open}`,
    itsStory: (story) => `its story ${story}`,
    none: "No done card can go: each is held by an open card, or the column is empty.",
    noBoard: "No other board to archive to: create one first, for instance with sideco board new.",
    archive: (count) => (count === 1 ? "Archive 1 card" : `Archive ${count} cards`),
    cancel: "Cancel",
  },
  fr: {
    button: "Archiver les cartes faites…",
    title: "Archiver les cartes faites",
    to: "Vers le tableau",
    leaving: (count) => (count === 1 ? "1 carte part" : `${count} cartes partent`),
    staying: (count) =>
      count === 1 ? "1 reste, tenue par une carte ouverte" : `${count} restent, tenues par une carte ouverte`,
    heldBy: (open) => `tenue par ${open}`,
    itsStory: (story) => `sa story ${story}`,
    none: "Aucune carte faite ne peut partir : chacune est tenue par une carte ouverte, ou la colonne est vide.",
    noBoard: "Aucun autre tableau où archiver : crées-en un d'abord, par exemple avec sideco board new.",
    archive: (count) => (count === 1 ? "Archiver 1 carte" : `Archiver ${count} cartes`),
    cancel: "Annuler",
  },
};
