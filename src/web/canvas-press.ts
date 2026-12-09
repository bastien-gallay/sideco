/**
 * A press on the board, told from a card carried, a link drawn or a double click: what a mark on a card
 * answers (a label's chip, T613's ↳). The board holds the pointer while a card is pressed, and draws the
 * card anew before the click: what is under the pointer says which mark.
 */
import { state } from "./store.ts";

/** How far a press may travel and still be a press on a mark, not a card carried by it. */
const PRESS_REACH = 4;

/** Calls `act` with the topmost element under a press on `canvas`, a single click that carried nothing. */
export function onCanvasPress(canvas: HTMLElement, act: (under: Element | null) => void): void {
  let down: { x: number; y: number } | undefined;
  const carried = (): boolean => canvas.querySelector("g.card.is-dragging") !== null;
  canvas.addEventListener("pointerdown", (event) => {
    down = state.linking === null ? { x: event.clientX, y: event.clientY } : undefined;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (down && (carried() || Math.hypot(event.clientX - down.x, event.clientY - down.y) > PRESS_REACH))
      down = undefined;
  });
  canvas.addEventListener("click", (event) => {
    const pressed = down !== undefined && event.detail < 2;
    down = undefined;
    if (pressed) act(document.elementFromPoint(event.clientX, event.clientY));
  });
}
