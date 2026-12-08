/**
 * A board's card in the page (S13): the head of a board says the card it details and opens it; a card's panel
 * says the board it opens. Their words and the card's mark are in origin-words.ts.
 */
import type { Origin } from "../domain/origin.ts";
import { type ContainersGesture, containersMade } from "./containers.ts";
import { h, region } from "./dom.ts";
import { locale } from "./locale.ts";
import { opensSaid, originSaid } from "./origin-words.ts";
import { openBoard, sendTogether, state } from "./store.ts";

let making = false;

/**
 * Opens a system's containers, made first if it opens no board yet, in one gesture (T569). A second click while
 * the first is under way would ask for the same board again: it waits.
 */
export async function runContainers(gesture: ContainersGesture): Promise<void> {
  if (gesture.opens) return openBoard(gesture.opens);
  const made = making ? undefined : containersMade(state.live, gesture);
  if (!made) return;
  making = true;
  if (await sendTogether(made.commands)) openBoard(made.board);
  making = false;
}

/** A row of a card's panel: one quiet button. */
const panelRow = (label: string, onclick: () => void) =>
  h("p", { class: "card-panel-opens" }, h("button", { type: "button", class: "quiet", onclick }, label));

/** In a system's panel, the same gesture as under its ⋯ (T569). */
export const containersRow = (gesture: ContainersGesture | undefined) =>
  gesture !== undefined && panelRow(gesture.label, () => void runContainers(gesture));

/**
 * The mark of a card that opens a board: taken before the board takes the pointer, which would choose the card or
 * carry it. Pressed, nothing else hears it; clicked, the board opens.
 */
function onMark(event: Event): void {
  const mark = event.target instanceof Element ? event.target.closest<SVGAElement>("a.card-opens") : null;
  const board = mark?.dataset.board;
  // A click with a key held is the browser's: a new tab, a new window.
  const modified = event instanceof MouseEvent && (event.metaKey || event.ctrlKey || event.shiftKey);
  if (!board || modified) return;
  event.stopPropagation();
  event.preventDefault();
  if (event.type === "click") openBoard(board);
}
for (const type of ["pointerdown", "mousedown", "click"]) window.addEventListener(type, onMark, true);

/** Beside the board's name, at the head of the page: the card it details, a click away. */
export const boardOrigin = h("span", { class: "board-origin" });

export const paintBoardOrigin = region(boardOrigin, (o: Origin | undefined) => {
  if (!o) return [];
  const { text, title } = originSaid(o, locale);
  const from = o.board;
  return from
    ? [h("button", { type: "button", class: "quiet", title, onclick: () => openBoard(from, o.card) }, text)]
    : [h("span", { class: "hint", title }, text)];
});

/** In a card's panel, the board it opens: a click opens it. */
export const opensRow = (opens: { id: string; title: string } | undefined) =>
  opens !== undefined && panelRow(opensSaid(opens.title, locale), () => openBoard(opens.id));
