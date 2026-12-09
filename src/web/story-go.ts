/**
 * A task's ↳ leads to its story (T613): a click on the mark, or U on the card, chooses the story and shows it.
 * Chosen, the story opens the column or the pile that folded it (lane-fold.ts).
 */
import { kinOf } from "../domain/kin.ts";
import { onCardKey } from "./card-key.ts";
import { currentBoard } from "./store.ts";

/** Listens to the ↳ of the cards on `canvas` and to U; `goTo` chooses a card and brings it in sight. */
export function mountStoryGo(canvas: HTMLElement, goTo: (id: string) => void): void {
  // Read under the pointer, not on the event: the card chosen as it was pressed is drawn anew before the click.
  canvas.addEventListener("click", ({ clientX, clientY }) => {
    const up = document
      .elementsFromPoint(clientX, clientY)
      .find((el) => el.matches("text.card-kin[data-go]"))
      ?.getAttribute("data-go");
    if (up) goTo(up);
  });
  onCardKey("u", (_event, on) => {
    const board = currentBoard();
    const up = board && kinOf(board, on).parent;
    if (!up) return false;
    goTo(up);
    return true;
  });
}
