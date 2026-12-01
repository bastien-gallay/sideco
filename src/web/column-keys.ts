/**
 * G, then a digit, on a board of columns (T339): the keyboard goes to that column, on its first card, or on its
 * name when it has none. The digits alone are the tabs of the right panel (T338): G comes first, so they stay so.
 */
import { findFormat, lanesOf } from "../domain/formats.ts";
import { cardOf } from "./card-key.ts";
import { cardNode } from "./lane-scroll.ts";
import { currentBoard } from "./store.ts";

/** How long G waits for its digit. */
const WAIT_MS = 1500;
let armed = 0;

/** The column a digit names, by where the key stands as for the tabs: the key of 1 writes & on a French keyboard. */
const digitOf = (event: KeyboardEvent): number | undefined => {
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code)?.[1];
  return digit === undefined ? undefined : Number(digit);
};

function toColumn(n: number): boolean {
  const board = currentBoard();
  const format = findFormat(board?.format ?? "");
  const lane = board && format?.ownLanes && !format.grid ? lanesOf(board)[n - 1] : undefined;
  if (!board || lane === undefined) return false;
  const first = board.elements.find((e) => e.lane === lane);
  const to =
    (first && cardNode(first.id)) ??
    document.querySelector<SVGElement>(`text.lane-label[data-lane="${CSS.escape(lane)}"]`);
  to?.focus({ preventScroll: true });
  to?.scrollIntoView({ block: "nearest", inline: "nearest" });
  return to !== null && to !== undefined;
}

document.addEventListener(
  "keydown",
  (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const onBoard =
      cardOf(event.target) !== undefined || (event.target as Element | null)?.closest?.("text.lane-label");
    if (!onBoard || document.querySelector("dialog[open]")) return;
    const n = Date.now() < armed ? digitOf(event) : undefined;
    if (event.key === "g" || event.key === "G") armed = Date.now() + WAIT_MS;
    else if (n !== undefined) armed = 0;
    else return;
    if (n !== undefined && !toColumn(n)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  },
  true,
);
