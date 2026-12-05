/**
 * The card chosen goes on top of its pile (T460, S455): a button of its panel,
 * for a point of a pile that is not the one seen. Shared and in the journal:
 * Claude reads the same pile. Its words live here, as messages.ts is at its ceiling.
 */
import { kinOf } from "../domain/kin.ts";
import type { Board } from "../domain/workspace.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";
import { currentBoard, send } from "./store.ts";

const WORDS = { en: "Put on top of its pile", fr: "Mettre sur le dessus de la pile" } as const;

/** Whether the card is in a pile, not on top of it: it can be put there. */
export function toTop(board: Board, id: string): boolean {
  const kin = kinOf(board, id);
  return kin.gathered && kin.parent !== undefined;
}

/** The button that puts the card on top of its pile, on the board on screen. */
export function topButton(id: string): HTMLElement {
  const press = (): void => {
    const board = currentBoard();
    if (board) void send({ kind: "top", board: board.id, id });
  };
  return h("button", { type: "button", class: "quiet pile-top", onclick: press }, WORDS[locale]);
}
