/**
 * A card of a pile, from its panel (T460, S455, T666): put on top of its pile, for a point that is not the one seen;
 * taken out of it, for any of its points, the one on top too. Shared and in the journal: Claude reads the same pile.
 * No key: the panel's buttons are reached by Tab. Its words live here, as messages.ts is at its ceiling.
 */
import { inPile, kinOf } from "../domain/kin.ts";
import type { Board } from "../domain/workspace.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";
import { backTo } from "./roving-card.ts";
import { currentBoard, send } from "./store.ts";

const WORDS = {
  en: { top: "Put on top of its pile", out: "Take out of its pile" },
  fr: { top: "Mettre sur le dessus de la pile", out: "Sortir de la pile" },
} as const;

/** What the card can do with its pile: go on top, when it is in one and not there; leave it, when it is in one. */
export interface Pile {
  top: boolean;
  out: boolean;
}

export function pileOf(board: Board, id: string): Pile {
  const kin = kinOf(board, id);
  return { top: kin.gathered && kin.parent !== undefined, out: inPile(kin) };
}

/** The buttons of the card's pile, on the board on screen: each one command, one undo. */
export function pileButtons(id: string, pile: Pile): HTMLElement[] {
  const button = (cls: string, words: string, kind: "top" | "ungather"): HTMLElement => {
    const press = (): void => {
      const board = currentBoard();
      // The button pressed goes once done: the keyboard to the pile's other one, else back to the card Tab stops at.
      if (board)
        void send({ kind, board: board.id, id }).then(() =>
          requestAnimationFrame(() => backTo(document.querySelector<HTMLElement>(".card-panel .pile-out"))),
        );
    };
    return h("button", { type: "button", class: `quiet ${cls}`, onclick: press }, words);
  };
  return [
    ...(pile.top ? [button("pile-top", WORDS[locale].top, "top")] : []),
    ...(pile.out ? [button("pile-out", WORDS[locale].out, "ungather")] : []),
  ];
}
