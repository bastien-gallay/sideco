/**
 * A board's card in the page (S13): the head of a board says the card it details and opens it; a card's panel
 * says the board it opens. Their words and the card's mark are in origin-words.ts.
 */
import type { Origin } from "../domain/origin.ts";
import type { ContainersGesture } from "./containers.ts";
import { h, region } from "./dom.ts";
import { locale } from "./locale.ts";
import { opensSaid, originSaid } from "./origin-words.ts";
import { openBoard, sendTogether } from "./store.ts";

/** Makes a system's containers if it opens no board yet, in one gesture, then opens them (T569). */
export async function runContainers(gesture: ContainersGesture): Promise<void> {
  if (gesture.commands.length === 0 || (await sendTogether(gesture.commands))) openBoard(gesture.board);
}

/** In a system's panel, the same gesture as under its ⋯ (T569). */
export const containersRow = (gesture: ContainersGesture | undefined) =>
  gesture !== undefined &&
  h(
    "p",
    { class: "card-panel-opens" },
    h("button", { type: "button", class: "quiet", onclick: () => runContainers(gesture) }, gesture.label),
  );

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
  opens !== undefined &&
  h(
    "p",
    { class: "card-panel-opens" },
    h(
      "button",
      { type: "button", class: "quiet", onclick: () => openBoard(opens.id) },
      opensSaid(opens.title, locale),
    ),
  );
