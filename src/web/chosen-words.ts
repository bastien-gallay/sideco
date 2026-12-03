/** The words of the cards chosen together (S333), in each language: chosen-more.ts holds what they do. */
import type { Locale } from "../domain/i18n.ts";

export type Act = "done" | "remove";

export const WORDS: Record<
  Locale,
  {
    chosen: (cards: number) => string;
    done: string;
    undone: string;
    remove: string;
    leave: string;
    added: (id: string, cards: number) => string;
    out: (id: string, cards: number) => string;
    did: (what: Act, cards: number) => string;
    label: (cards: number) => string;
    labelHint: string;
    labelled: (labels: string, cards: number) => string;
    worn: (labels: string) => string;
    join: (head: string, gathered: boolean) => string;
    joined: (head: string, cards: number, gathered: boolean) => string;
    lane: (cards: number) => string;
    laneHint: string;
    moved: (lane: string, cards: number) => string;
    boards: string;
    copies: string;
    copied: (board: string, cards: number) => string;
  }
> = {
  en: {
    chosen: (cards) => `${cards} cards chosen`,
    label: (cards) => `Add a label to the ${cards} cards chosen`,
    labelHint: "Label them: type:bug, @name… (Enter)",
    labelled: (labels, cards) =>
      `${labels} added to ${cards} card${cards > 1 ? "s" : ""}: Undo takes it back at once`,
    worn: (labels) => `The cards chosen all wear ${labels} already`,
    join: (head, gathered) => (gathered ? `Gather on ${head}` : `Attach to ${head}`),
    joined: (head, cards, gathered) =>
      `${cards} card${cards > 1 ? "s" : ""} ${gathered ? "gathered on" : "attached to"} ${head}: Undo takes it back at once`,
    lane: (cards) => `Move the ${cards} cards chosen to a column or a board`,
    laneHint: "Move to…",
    moved: (lane, cards) =>
      `${cards} card${cards > 1 ? "s" : ""} moved to ${lane}: Undo takes it back at once`,
    boards: "Another board, ids kept",
    copies: "A copy on another board, new ids",
    copied: (board, cards) =>
      `${cards} card${cards > 1 ? "s" : ""} copied to ${board}: the copies are new cards`,
    done: "Mark done (D)",
    undone: "Mark not done (D)",
    remove: "Remove (Delete)",
    leave: "Keep one",
    added: (id, cards) => `${id} kept: ${cards} cards chosen`,
    out: (id, cards) => `${id} no longer kept: ${cards} cards chosen`,
    did: (what, cards) =>
      `${cards} cards ${what === "remove" ? "removed" : "marked"}: Undo takes it back at once`,
  },
  fr: {
    chosen: (cards) => `${cards} cartes choisies`,
    label: (cards) => `Étiqueter les ${cards} cartes choisies`,
    labelHint: "Les étiqueter : type:bug, @nom… (Entrée)",
    labelled: (labels, cards) =>
      `${labels} ajouté à ${cards} carte${cards > 1 ? "s" : ""} : Undo le retire d'un coup`,
    worn: (labels) => `Les cartes choisies portent déjà toutes ${labels}`,
    join: (head, gathered) => (gathered ? `Regrouper sur ${head}` : `Attacher à ${head}`),
    joined: (head, cards, gathered) =>
      `${cards} carte${cards > 1 ? "s" : ""} ${gathered ? "regroupée" : "attachée"}${cards > 1 ? "s" : ""} ${gathered ? "sur" : "à"} ${head} : Undo le défait d'un coup`,
    lane: (cards) => `Déplacer les ${cards} cartes choisies vers une colonne ou un tableau`,
    laneHint: "Déplacer vers…",
    moved: (lane, cards) =>
      `${cards} carte${cards > 1 ? "s" : ""} déplacée${cards > 1 ? "s" : ""} vers ${lane} : Undo ${cards > 1 ? "les" : "la"} ramène d'un coup`,
    boards: "Un autre tableau, ids gardés",
    copies: "Une copie sur un autre tableau, ids neufs",
    copied: (board, cards) =>
      `${cards} carte${cards > 1 ? "s" : ""} copiée${cards > 1 ? "s" : ""} vers ${board} : les copies sont des cartes neuves`,
    done: "Marquer faites (D)",
    undone: "Marquer non faites (D)",
    remove: "Supprimer (Suppr)",
    leave: "N'en garder qu'une",
    added: (id, cards) => `${id} gardée : ${cards} cartes choisies`,
    out: (id, cards) => `${id} n'est plus gardée : ${cards} cartes choisies`,
    did: (what, cards) =>
      `${cards} cartes ${what === "remove" ? "supprimées" : "marquées"} : Undo les ramène d'un coup`,
  },
};
