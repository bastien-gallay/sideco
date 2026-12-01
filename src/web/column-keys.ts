/**
 * G, then a digit, on a board of columns (T339): the keyboard goes to that column, on its first card, or on its
 * name when it has none. The digits alone are the tabs of the right panel (T338): G comes first, so they stay so.
 */
import { findFormat, hasColumns, lanesOf } from "../domain/formats.ts";
import { cardOf } from "./card-key.ts";
import { focusCardInView } from "./lane-scroll.ts";
import { currentBoard } from "./store.ts";
import { digitOfKey } from "./tab-keys.ts";

/** How long G waits for its digit. */
const WAIT_MS = 1500;
let armed = 0;

function toColumn(n: number): void {
  const board = currentBoard();
  const lane = board && hasColumns(findFormat(board.format)) ? lanesOf(board)[n - 1] : undefined;
  if (!board || lane === undefined) return;
  const first = board.elements.find((e) => e.lane === lane);
  if (first) focusCardInView(first.id);
  else document.querySelector<SVGElement>(`text.lane-label[data-lane="${CSS.escape(lane)}"]`)?.focus();
}

document.addEventListener(
  "keydown",
  (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const onBoard =
      cardOf(event.target) !== undefined || (event.target as Element | null)?.closest?.("text.lane-label");
    if (!onBoard || document.querySelector("dialog[open]")) return;
    // G waits for the very next key: a digit then goes to its column, even one the board has not, never to a tab.
    const n = Date.now() < armed ? digitOfKey(event) : undefined;
    const g = event.key === "g" || event.key === "G";
    armed = g ? Date.now() + WAIT_MS : 0;
    if (!g && n === undefined) return;
    if (n !== undefined) toColumn(n);
    event.preventDefault();
    event.stopImmediatePropagation();
  },
  true,
);
