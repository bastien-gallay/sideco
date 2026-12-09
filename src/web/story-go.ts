/**
 * A task's ↳ leads to its story (T613): a press on the mark, or U on the card, chooses the story and shows it.
 * Chosen, the story opens the column or the pile that folded it (lane-fold.ts).
 */
import { kinOf } from "../domain/kin.ts";
import { onCanvasPress } from "./canvas-press.ts";
import { onCardKey } from "./card-key.ts";
import { currentBoard } from "./store.ts";

/** Listens to the ↳ of the cards on `canvas` and to U; `goTo` chooses a card and brings it in sight. */
export function mountStoryGo(canvas: HTMLElement, goTo: (id: string) => void): void {
  onCanvasPress(canvas, (under) => {
    const up = under?.closest("text.card-kin[data-go]")?.getAttribute("data-go");
    if (up) goTo(up);
  });
  onCardKey("u", (_event, on) => {
    const board = currentBoard();
    const kin = board && kinOf(board, on);
    if (!kin?.parent || kin.gathered) return false;
    goTo(kin.parent);
    return true;
  });
}
